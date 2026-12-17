(async () => {
  const get = (id) => document.getElementById(id),
    panel = get("reviewPanel"),
    offer = get("offer"),
    state = get("state");
  const request = async (url, data) => {
    const r = await fetch(
      "/api/" + url,
      data
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(data),
          }
        : {},
    );
    if (!r.ok)
      throw Error(
        r.status === 409
          ? "Status changed or reference already verified. Refresh and check the order."
          : r.status === 401
            ? "Please sign in again."
            : "Request failed. Check your input and refresh.",
      );
    return data ? true : r.json();
  };
  try {
    const { enabled, demo, expired, amount } = await request("review");
    if (offer) {
      if (demo) offer.textContent = "Try the CV review demo • No payment";
      offer.hidden = !enabled || expired || (!demo && amount !== 49);
      return;
    }
    if (panel) {
      get("admin-refresh").addEventListener("click", () => location.reload());
      if (!enabled) return;
      const data = await request("admin/reviews");
      panel.hidden = false;
      const add = (parent, tag, text) => {
        const node = document.createElement(tag);
        node.textContent = text;
        parent.append(node);
        return node;
      };
      add(
        panel,
        "h2",
        demo ? "DEMO orders • No money received" : "CV reviews • PKR 49",
      );
      if (!data.orders.length) add(panel, "p", "No orders yet.");
      for (const o of data.orders) {
        const row = add(panel, "article", "");
        row.style.cssText =
          "padding:16px 0;border-bottom:1px solid #ddd;overflow-wrap:anywhere";
        add(row, "strong", o.role + " • PKR " + o.amount_pkr + " • " + o.email);
        add(row, "p", o.id + " / " + new Date(o.created_at).toLocaleString());
        add(row, "p", o.status + " • " + (o.submitted_ref || "No reference"));
        const action = (label, key, msg) => {
          const b = add(row, "button", label);
          b.className = "btn";
          b.type = "button";
          b.onclick = async () => {
            if (!confirm(msg)) return;
            b.disabled = true;
            try {
              await request("admin/reviews", {
                id: o.id,
                action: key,
                confirmed: true,
                reference: o.submitted_ref,
              });
              location.reload();
            } catch (e) {
              b.disabled = false;
              alert(e.message);
            }
          };
        };
        if (o.status === "pending" && o.submitted_ref) {
          action(
            demo ? "Simulate verification" : "Verify payment",
            "verify",
            demo
              ? "Simulate a payment in demo mode?"
              : "Have you checked the payer, reference and PKR " +
                  o.amount_pkr +
                  " credit in your bank history?",
          );
          action(
            "Request corrected reference",
            "reset",
            "Clear this reference so the customer can correct it?",
          );
        }
        if (o.status === "paid")
          action("Mark delivered", "deliver", "Have you sent the review?");
      }
      return;
    }
    get("reloadReview").onclick = () => location.reload();
    if (!enabled) {
      state.textContent = "Orders are closed.";
      return;
    }
    get("mode").textContent = demo
      ? "DEMO ONLY • No money or service will be exchanged"
      : "Askari Bank • Manual verification";
    if (demo) {
      get("newReview").querySelector("button").textContent =
        "Create demo order";
    }
    let order;
    try {
      order = (await request("review/order")).order;
    } catch (e) {
      get("loginReview").hidden = false;
      throw e;
    }
    const form = (id, url) => {
      const f = get(id);
      f.hidden = false;
      f.onsubmit = async (e) => {
        e.preventDefault();
        const button = f.querySelector("button");
        button.disabled = true;
        try {
          await request(url, Object.fromEntries(new FormData(f)));
          location.reload();
        } catch (err) {
          get("notice").textContent = err.message;
          button.disabled = false;
        }
      };
    };
    if (!order && (expired || (!demo && amount !== 49))) {
      state.textContent =
        "New payments are temporarily unavailable. Please check back later.";
      return;
    }
    if (!order) {
      state.textContent = "Choose a target role.";
      form("newReview", "review/order");
      return;
    }
    state.textContent =
      order.role +
      " • PKR " +
      order.amount_pkr +
      " • " +
      order.id +
      " • " +
      (order.status === "pending" && order.submitted_ref
        ? "Reference received. Awaiting verification. Do not pay again."
        : {
            pending: "Awaiting your transfer",
            paid: "Payment verified. Check your email for the CV request.",
            delivered: "Review delivered. Please check your inbox.",
          }[order.status]);
    if (order.status !== "pending" || order.submitted_ref) return;
    get("transfer").hidden = false;
    get("instructions").textContent = demo
      ? "Enter a fictional reference such as TEST1234. Do not transfer funds."
      : "Already paid? Skip the transfer and enter your reference below. Otherwise, scan this QR in your banking app. Check the recipient against the name on the image and confirm PKR 49. Stop if either differs. Check the expiry date on the QR image.";
    if (expired)
      get("instructions").textContent =
        "New payments are unavailable. Only submit a reference if you have already paid.";
    if (order.amount_pkr !== 49) {
      get("instructions").textContent =
        "This is an earlier order. If you already paid, enter the original reference below. Do not pay twice.";
      if (!expired && amount === 49) {
        const change = get("changePrice");
        change.hidden = false;
        change.onclick = async () => {
          if (
            !confirm(
              "Only continue if you have not sent any payment for this order. Change the price to PKR 49?",
            )
          )
            return;
          try {
            await request("review/reprice", { unpaid: true });
            location.reload();
          } catch (e) {
            get("notice").textContent = e.message;
          }
        };
      }
    } else if (!demo && !expired && amount === 49) {
      get("bankQR").onerror = () => {
        get("notice").textContent =
          "Payment code unavailable. Please refresh before paying. If you paid already, submit the reference only.";
        get("bankQR").hidden = true;
      };
      get("bankQR").src = "/api/review/qr";
      get("downloadQR").hidden = false;
      get("bankQR").hidden = false;
    }
    form("referenceForm", "review/reference");
  } catch (e) {
    if (state) state.textContent = e.message;
    else if (panel && e.message !== "Please sign in again.")
      console.warn("Order panel unavailable");
  }
})();
