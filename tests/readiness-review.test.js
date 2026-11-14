"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const source=(name)=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");

test("cookie-backed API mutations reject a hostile Origin or Referer",()=>{
 const file=source("server.js");
 const snippet=file.match(/function sameOriginMutation\(req,res,next\)\{[\s\S]*?\n\}(?=\napp\.use\("\/api",sameOriginMutation\))/);
 assert.ok(snippet,"Same-origin middleware must exist");
 const middleware=vm.runInNewContext("("+snippet[0]+")",{URL});
 function invoke(headers,method="POST"){
  let code=200,response=null,passed=false;
  const req={method,protocol:"https",get:(key)=>headers[key.toLowerCase()]|| (key==="host"?"careerbridge-pk.onrender.com":undefined)};
  const res={status(c){code=c;return this},json(value){response=value;return this}};
  middleware(req,res,()=>{passed=true});return {code,response,passed};
 }
 assert.equal(invoke({origin:"https://other.example"}).code,403);
 assert.equal(invoke({referer:"https://other.example/attack"},"DELETE").code,403);
 assert.equal(invoke({origin:"null"}).code,403);
 assert.equal(invoke({origin:"https://careerbridge-pk.onrender.com"}).passed,true);
 assert.equal(invoke({origin:"https://other.example"},"GET").passed,true);
});

test("dashboard onboarding correctly identifies the next action",()=>{
 const file=source("dashboard.js");
 const snippet=file.match(/function renderOnboarding\(profile,match,saved,applications\)\{[\s\S]*?\n\}(?=\nfunction skillTags)/);
 assert.ok(snippet);
 const nodes={};
 function element(tag){return {tag,children:[],hidden:false,append(...kids){this.children.push(...kids)},replaceChildren(){this.children=[]},setAttribute(k,v){this[k]=v}}}
 const doc={createElement:element};
 const el=(id)=>nodes[id]||(nodes[id]=element("div"));
 const set=(id,value)=>{el(id).textContent=value};
 const render=vm.runInNewContext("("+snippet[0]+")",{document:doc,el,set});
 render(null,null,[],[]);
 assert.equal(nodes["onboarding-progress"].textContent,"0 of 4 steps");
 assert.equal(nodes["onboarding-next"].href,"student-profile.html");
 assert.equal(nodes["onboarding-steps"].children.length,4);
 render({degree:"BSc"},{percentage:67},[{id:1}],[{id:1}]);
 assert.equal(nodes["onboarding-progress"].textContent,"4 of 4 steps");
 assert.equal(nodes["onboarding-next"].hidden,true);
});

test("registration flow and admin dashboard disclose onboarding gaps",()=>{
 assert.match(source("app.js"),/register\?"student-profile\.html":"dashboard\.html"/);
 assert.match(source("server.js"),/AS missing_profiles/);
 assert.match(source("server.js"),/AS cv_uploads/);
 assert.match(source("admin.js"),/Registered accounts \(unverified\)/);
 assert.match(source("dashboard.html"),/id="invite-student-btn"/);
 assert.doesNotMatch(source("auth.html"),/CV upload is not supported in this version/);
});
