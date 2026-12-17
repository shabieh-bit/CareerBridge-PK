"use strict";
const path = require("node:path");
const crypto = require("node:crypto");
const isDemo = () => process.env.REVIEW_MODE === "demo";
module.exports = function mountReviews({
  app,
  pool,
  requireUser,
  requireAdmin,
  handle,
}) {
  const fsReview = require("node:fs");
  // Keep the receiving QR out of the public web root and repository.
  const encoded = process.env.REVIEW_WEBP_B64 || "";
  const bytes = Buffer.from(encoded,"base64");
  const validImage = bytes.length > 100 && bytes.length < 1048576 &&
    bytes.subarray(0,4).toString()==="RIFF" && bytes.subarray(8,12).toString()==="WEBP" &&
    bytes.readUInt32LE(4)+8===bytes.length &&
    crypto.createHash("sha256").update(bytes).digest("hex")===process.env.REVIEW_WEBP_SHA256;

  function expiredReview() {
    return Date.now() >= Date.parse("2027-01-18T00:00:00+05:00");
  }
  function reviewEnabled() {
    if (isDemo()) return true;
    if (encoded) return process.env.REVIEW_MODE==="live" && validImage;
    if (
      process.env.REVIEW_MODE !== "live" ||
      !process.env.REVIEW_QR_FILE ||
      !path.isAbsolute(process.env.REVIEW_QR_FILE)
    )
      return false;
    try {
      const file = fsReview.realpathSync(process.env.REVIEW_QR_FILE);
      return (
        !file.startsWith(fsReview.realpathSync(__dirname) + path.sep) &&
        file.endsWith(".webp") &&
        fsReview.statSync(file).isFile()
      );
    } catch {
      return false;
    }
  }
  const reviewGate = (req, res, next) =>
    reviewEnabled() ? next() : res.sendStatus(404);
  app.get("/api/review", (_, res) =>
    res.json({
      enabled: reviewEnabled(),
      expired: process.env.REVIEW_MODE === "live" && expiredReview(),
      demo: isDemo(),
    }),
  );
  app.get(
    "/api/review/order",
    requireUser,
    reviewGate,
    handle(async (req, res) => {
      const { rows } = await pool.query(
        "SELECT id,role,status,submitted_ref FROM review_orders WHERE user_id=$1 AND demo=$2",
        [req.user.id, isDemo()],
      );
      res.json({ order: rows[0] || null });
    }),
  );
  app.post(
    "/api/review/order",
    requireUser,
    reviewGate,
    handle(async (req, res) => {
      if (process.env.REVIEW_MODE === "live" && expiredReview())
        return res.sendStatus(410);
      const role =
        typeof req.body?.role === "string" ? req.body.role.trim() : "";
      if (!role || role.length > 100) return res.sendStatus(400);
      await pool.query(
        "INSERT INTO review_orders(id,user_id,role,demo) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [crypto.randomUUID(), req.user.id, role, isDemo()],
      );
      res.json({ ok: true });
    }),
  );
  app.get(
    "/api/review/qr",
    requireUser,
    reviewGate,
    handle(async (req, res) => {
      if (isDemo() || expiredReview()) return res.sendStatus(404);
      const { rows } = await pool.query(
        "SELECT id FROM review_orders WHERE user_id=$1 AND demo=false AND status='pending' AND submitted_ref IS NULL",
        [req.user.id],
      );
      if (!rows.length) return res.sendStatus(403);
      res
        .set("Cross-Origin-Resource-Policy","same-origin").type("image/webp")
        .send(validImage ? bytes : await fsReview.promises.readFile(process.env.REVIEW_QR_FILE));
    }),
  );
  const readReference = (x) =>
    typeof x === "string" ? x.trim().toUpperCase() : "";
  app.post(
    "/api/review/reference",
    requireUser,
    reviewGate,
    handle(async (req, res) => {
      const ref = readReference(req.body?.reference);
      if (!/^[A-Z0-9_-]{5,64}$/.test(ref)) return res.sendStatus(400);
      const result = await pool.query(
        "UPDATE review_orders SET submitted_ref=$1 WHERE user_id=$2 AND demo=$3 AND status='pending' AND submitted_ref IS NULL RETURNING id",
        [ref, req.user.id, isDemo()],
      );
      res.sendStatus(result.rows.length ? 200 : 409);
    }),
  );
  app.get(
    "/api/admin/reviews",
    requireUser,
    requireAdmin,
    reviewGate,
    handle(async (req, res) => {
      const { rows } = await pool.query(
        "SELECT o.id,o.role,o.status,o.submitted_ref,o.created_at,u.email FROM review_orders o JOIN users u ON u.id=o.user_id WHERE o.demo=$1 ORDER BY o.created_at DESC",
        [isDemo()],
      );
      res.json({ demo: isDemo(), orders: rows });
    }),
  );
  app.post(
    "/api/admin/reviews",
    requireUser,
    requireAdmin,
    reviewGate,
    handle(async (req, res) => {
      const { id, action } = req.body || {};
      if (
        typeof id !== "string" ||
        !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)
      )
        return res.sendStatus(400);
      let result;
      if (action === "verify" && req.body.confirmed === true) {
        try {
          result = await pool.query(
            "UPDATE review_orders SET status='paid',verified_ref=$1||submitted_ref,verified_at=now(),verified_by=$2 WHERE id=$3 AND demo=$4 AND status='pending' AND submitted_ref IS NOT NULL AND submitted_ref=$5 RETURNING id",
            [
              isDemo() ? "demo:" : "live:",
              req.user.id,
              id,
              isDemo(),
              readReference(req.body.reference),
            ],
          );
        } catch (e) {
          if (e.code === "23505") return res.sendStatus(409);
          throw e;
        }
      } else if (action === "deliver") {
        result = await pool.query(
          "UPDATE review_orders SET status='delivered' WHERE id=$1 AND demo=$2 AND status='paid' RETURNING id",
          [id, isDemo()],
        );
      } else if (action === "reset") {
        result = await pool.query(
          "UPDATE review_orders SET submitted_ref=NULL WHERE id=$1 AND demo=$2 AND status='pending' AND submitted_ref=$3 RETURNING id",
          [id, isDemo(), readReference(req.body.reference)],
        );
      } else return res.sendStatus(400);
      res.sendStatus(result.rows.length ? 200 : 409);
    }),
  );
};
