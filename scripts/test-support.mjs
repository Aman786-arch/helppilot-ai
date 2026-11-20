import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

// Execute the actual service against a scoped, transactional in-memory double.
// No PostgreSQL connection, real session, or persistent fixture is used.
for (const file of ["lib/support-validation.ts", "lib/server/auth/policy.ts", "lib/server/support/cursor.ts", "lib/server/support/service.ts"]) {
  const destination = resolve("artifacts/support-tests", file.replace(/\.ts$/, ".mjs")); mkdirSync(dirname(destination), { recursive: true });
  const output = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  writeFileSync(destination, output.replace(/(from\s*["'])(\.[^"']+)(["'])/g, "$1$2.mjs$3"));
}
const load = file => import(pathToFileURL(resolve("artifacts/support-tests", file + ".mjs")).href);
const { createSupportService } = await load("lib/server/support/service");
const { encodeSupportCursor, decodeSupportCursor } = await load("lib/server/support/cursor");
const validation = await load("lib/support-validation");
const { AccessDeniedError } = await load("lib/server/auth/policy");
const A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const userA = "33333333-3333-4333-8333-333333333333", userB = "44444444-4444-4444-8444-444444444444";
const memberA = "55555555-5555-4555-8555-555555555555", memberB = "66666666-6666-4666-8666-666666666666";
const customerA = "77777777-7777-4777-8777-777777777777", customerB = "88888888-8888-4888-8888-888888888888";
const conversationA = "99999999-9999-4999-8999-999999999999", conversationB = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const baseDate = new Date("2026-01-01T12:00:00.000Z");
function store(options = {}) {
  let state = {
    users: [{ id: userA, deletedAt: null }, { id: userB, deletedAt: null }],
    members: [{ id: memberA, workspaceId: A, userId: userA, role: options.role ?? "OWNER", deactivatedAt: null }, { id: memberB, workspaceId: B, userId: userB, role: "OWNER", deactivatedAt: null }],
    customers: [{ id: customerA, workspaceId: A, name: "Customer A", email: "a@offline.invalid", phone: null }, { id: customerB, workspaceId: B, name: "Customer B", email: "b@offline.invalid", phone: null }],
    conversations: [{ id: conversationA, workspaceId: A, customerId: customerA, subject: "Question A", status: "OPEN", priority: "NORMAL", createdAt: baseDate, updatedAt: baseDate, resolvedAt: null }, { id: conversationB, workspaceId: B, customerId: customerB, subject: "Question B", status: "OPEN", priority: "NORMAL", createdAt: baseDate, updatedAt: baseDate, resolvedAt: null }], messages: [],
  };
  const calls = [];
  const scoped = (rows, pair) => rows.find(row => row.workspaceId === pair.workspaceId && row.id === pair.id);
  function match(row, where, draft) {
    if (where.workspaceId && row.workspaceId !== where.workspaceId) return false;
    if (where.status && row.status !== where.status) return false;
    if (where.AND && !where.AND.every(part => match(row, part, draft))) return false;
    if (where.OR && !where.OR.some(part => match(row, part, draft))) return false;
    for (const field of ["id", "updatedAt", "createdAt"]) if (where[field]) {
      const value = where[field];
      if (value.lt !== undefined ? !(row[field] < value.lt) : +row[field] !== +value && row[field] !== value) return false;
    }
    if (where.subject && !row.subject.toLowerCase().includes(where.subject.contains.toLowerCase())) return false;
    if (where.customer) { const customer = draft.customers.find(c => c.id === row.customerId); for (const [field, value] of Object.entries(where.customer)) if (!customer[field].toLowerCase().includes(value.contains.toLowerCase())) return false; }
    return true;
  }
  const db = { async $transaction(work, config) {
    assert.equal(config.isolationLevel, "ReadCommitted"); calls.push("transaction");
    const draft = structuredClone(state);
    const tx = {
      async $queryRaw(parts, ...values) {
        const sql = parts.join("?"); calls.push(sql);
        if (sql.includes('FROM "User"')) { assert.match(sql, /FOR SHARE/); return draft.users.filter(row => row.id === values[0] && row.deletedAt === null); }
        if (sql.includes('FROM "WorkspaceMember"')) { assert.match(sql, /FOR SHARE/); return draft.members.filter(row => row.workspaceId === values[0] && row.userId === values[1] && row.deactivatedAt === null); }
        assert.match(sql, /FROM "Conversation".*FOR UPDATE/); return draft.conversations.filter(row => row.workspaceId === values[0] && row.id === values[1]);
      },
      workspaceMember: { async findUnique({ where }) { const member = draft.members.find(m => m.workspaceId === where.workspaceId_userId.workspaceId && m.userId === where.workspaceId_userId.userId); return member ? { ...member, user: draft.users.find(u => u.id === member.userId) } : null; } },
      customer: {
        async findUnique({ where }) { assert.ok(where.workspaceId_id); return scoped(draft.customers, where.workspaceId_id) ?? null; },
        async findMany({ where, take }) { assert.ok(where.workspaceId); return draft.customers.filter(row => row.workspaceId === where.workspaceId && (!where.OR || where.OR.some(part => Object.entries(part).every(([field, value]) => row[field].toLowerCase().includes(value.contains.toLowerCase()))))).slice(0, take); },
        async create({ data }) { if (draft.customers.some(c => c.workspaceId === data.workspaceId && c.email === data.email)) throw { code: "P2002" }; const row = { ...data, id: randomUUID() }; draft.customers.push(row); return row; },
      },
      conversation: {
        async findUnique({ where }) { assert.ok(where.workspaceId_id); const row = scoped(draft.conversations, where.workspaceId_id); return row ? { ...row, customer: scoped(draft.customers, { workspaceId: row.workspaceId, id: row.customerId }) } : null; },
        async findMany({ where, orderBy, take, select }) {
          assert.ok(where.workspaceId); assert.deepEqual(orderBy, [{ updatedAt: "desc" }, { id: "desc" }]); assert.equal(take, 26); assert.equal(select.messages.where.workspaceId, where.workspaceId);
          return draft.conversations.filter(row => match(row, where, draft)).sort((a, b) => b.updatedAt - a.updatedAt || b.id.localeCompare(a.id)).slice(0, take).map(row => ({ ...row, customer: draft.customers.find(c => c.id === row.customerId), messages: draft.messages.filter(m => m.workspaceId === row.workspaceId && m.conversationId === row.id).sort((a,b) => b.createdAt - a.createdAt || b.id.localeCompare(a.id)).slice(0,1) }));
        },
        async create({ data }) { if (options.failConversation) throw new Error("synthetic creation failure"); const row = { ...data, id: randomUUID(), status: "OPEN", priority: "NORMAL", createdAt: new Date(), updatedAt: new Date(), resolvedAt: null }; draft.conversations.push(row); return row; },
        async update({ where, data }) { if (options.failUpdate) throw new Error("synthetic update failure"); const row = scoped(draft.conversations, where.workspaceId_id); assert.ok(row); Object.assign(row, data); if (!data.updatedAt) row.updatedAt = new Date(); return row; },
      },
      message: {
        async create({ data }) { if (options.failMessage) throw new Error("synthetic message failure"); const id=data.id??randomUUID();if(draft.messages.some(m=>m.id===id))throw{code:'P2002'};const row = { ...data, id, createdAt: new Date(), memberSender: { user: { name: "Offline Agent" } } }; draft.messages.push(row); return row; },
        async findFirst({where}) {assert.ok(where.workspaceId&&where.conversationId&&where.id);return draft.messages.find(m=>m.workspaceId===where.workspaceId&&m.conversationId===where.conversationId&&m.id===where.id)??null;},
        async findMany({ where, orderBy, take }) { assert.ok(where.workspaceId && where.conversationId); assert.deepEqual(orderBy, [{ createdAt: "desc" }, { id: "desc" }]); assert.ok([12, 51].includes(take)); return draft.messages.filter(m => m.conversationId === where.conversationId && match(m, where, draft)).sort((a,b) => b.createdAt-a.createdAt || b.id.localeCompare(a.id)).slice(0,take); },
      },
    };
    const result = await work(tx); state = draft; return result;
  } };
  return { state: () => state, edit: work => work(state), calls, service: createSupportService(db, async () => { if (options.anonymous) throw new Error("offline missing session"); return { id: options.actor ?? userA }; },{beforeMutation:options.beforeMutation}) };
}

test('distributed admission runs after tenant authorization, before every mutation, and never blocks reads',async()=>{
 let attempts=0;const s=store({beforeMutation:async(workspace,actor)=>{assert.equal(workspace,A);assert.equal(actor,userA);attempts++;return false;}});
 await s.service.list(A);assert.equal(attempts,0);await assert.rejects(s.service.reply(B,conversationB,{content:'denied'}),AccessDeniedError);assert.equal(attempts,0);
 for(const work of [()=>s.service.reply(A,conversationA,{content:'denied'}),()=>s.service.setStatus(A,conversationA,{status:'RESOLVED'}),()=>s.service.createCustomer(A,{name:'No',email:'no@offline.invalid'}),()=>s.service.createConversation(A,{customerMode:'existing',customerId:customerA,subject:'No'})])await assert.rejects(work,validation.SupportLimitedError);
 assert.equal(attempts,4);assert.equal(s.state().messages.length,0);assert.equal(s.state().customers.length,2);assert.equal(s.state().conversations.length,2);
 const outage=store({beforeMutation:async()=>{throw Error('OFFLINE_REDIS_OUTAGE');}});await assert.rejects(outage.service.reply(A,conversationA,{content:'denied'}));assert.equal(outage.state().messages.length,0);
});

test('agent identical request retries append once; changed payload, sender or tenant replays are rejected',async()=>{
 const s=store(),id=randomUUID(),input={content:'One agent reply',requestId:id};await s.service.reply(A,conversationA,input);await s.service.reply(A,conversationA,input);assert.equal(s.state().messages.length,1);
 await assert.rejects(s.service.reply(A,conversationA,{...input,content:'Changed replay'}),validation.SupportInputError);await assert.rejects(s.service.reply(B,conversationB,input),AccessDeniedError);
 s.edit(d=>{d.messages[0].senderType='CUSTOMER';});await assert.rejects(s.service.reply(A,conversationA,input),validation.SupportInputError);assert.equal(s.state().messages.length,1);
});
test("anonymous calls fail before a database transaction", async () => { const s=store({anonymous:true}); await assert.rejects(s.service.list(A)); assert.equal(s.calls.length,0); });
test("empty workspaces return an empty page, and customer search remains tenant scoped",async()=>{const s=store();s.edit(d=>{d.conversations=d.conversations.filter(c=>c.workspaceId!==A);});assert.deepEqual(await s.service.list(A),{items:[],next:null});assert.equal((await s.service.customers(A,"Customer B")).length,0);assert.equal((await s.service.customers(A,"a@offline.invalid"))[0].id,customerA);});
test("cross-account/workspace selection and inactive/deleted memberships are denied", async () => {
  for(const edit of [s=>{s.members[0].deactivatedAt=new Date();},s=>{s.users[0].deletedAt=new Date();},s=>{s.members[0].userId=userB;}]){const s=store();s.edit(edit);await assert.rejects(s.service.list(A),AccessDeniedError);}
  const s=store();await assert.rejects(s.service.list(B),AccessDeniedError);await assert.rejects(store({actor:userB}).service.detail(A,conversationA),AccessDeniedError);
});
test("workspace switching is restricted to active memberships and keeps results scoped", async()=>{const s=store();s.edit(d=>d.members.push({id:randomUUID(),workspaceId:B,userId:userA,role:"AGENT",deactivatedAt:null}));assert.deepEqual((await s.service.list(A)).items.map(c=>c.id),[conversationA]);assert.deepEqual((await s.service.list(B)).items.map(c=>c.id),[conversationB]);});
test("customer creation normalizes contacts and enforces role and workspace uniqueness",async()=>{const s=store();const c=await s.service.createCustomer(A,{name:" New customer ",email:"NEW@offline.invalid",phone:""});assert.equal(c.workspaceId,A);assert.equal(c.email,"new@offline.invalid");assert.equal(c.phone,null);await assert.rejects(s.service.createCustomer(A,{name:"Duplicate",email:c.email}),e=>e.code==="P2002");await assert.rejects(store({role:"AGENT"}).service.createCustomer(A,{name:"No",email:"no@offline.invalid"}),AccessDeniedError);});
test("new customer, case and optional agent message commit atomically",async()=>{const s=store();const id=await s.service.createConversation(A,{customerMode:"new",name:"New",email:"new@offline.invalid",subject:"New question",content:"Agent context"});const d=s.state();assert.equal(d.customers.length,3);assert.equal(d.conversations.find(c=>c.id===id).workspaceId,A);assert.equal(d.messages[0].memberSenderId,memberA);assert.equal(d.messages[0].senderType,"AGENT");});
test("creation failure rolls back both customer and conversation",async()=>{for(const options of [{failConversation:true},{failMessage:true}]){const s=store(options);await assert.rejects(s.service.createConversation(A,{customerMode:"new",name:"New",email:"new@offline.invalid",subject:"Question",content:"Message"}));assert.equal(s.state().customers.length,2);assert.equal(s.state().conversations.length,2);assert.equal(s.state().messages.length,0);}});
test("agents can create existing-customer cases but cannot create new customers",async()=>{const s=store({role:"AGENT"});await s.service.createConversation(A,{customerMode:"existing",customerId:customerA,subject:"Agent case"});await assert.rejects(s.service.createConversation(A,{customerMode:"new",name:"No",email:"no@offline.invalid",subject:"No"}),AccessDeniedError);});
test("forged and foreign customer/conversation IDs never grant read/write access",async()=>{const s=store();await assert.rejects(s.service.createConversation(A,{customerMode:"existing",customerId:customerB,subject:"Wrong tenant"}),AccessDeniedError);for(const id of [conversationB,randomUUID(),"forged"]){await assert.rejects(s.service.detail(A,id),AccessDeniedError);await assert.rejects(s.service.reply(A,id,{content:"Forbidden"}),AccessDeniedError);await assert.rejects(s.service.setStatus(A,id,{status:"RESOLVED"}),AccessDeniedError);}assert.equal(s.state().messages.length,0);});
test("reply attribution is server-derived and message/activity updates are atomic",async()=>{const s=store();await s.service.reply(A,conversationA,{content:"A real agent reply"});assert.equal(s.state().messages[0].memberSenderId,memberA);assert.equal(s.state().messages[0].workspaceId,A);assert.ok(s.state().conversations[0].updatedAt>baseDate);assert.equal((await s.service.detail(A,conversationA)).messages.length,1);assert.equal((await s.service.list(A)).items[0].messages[0].content,"A real agent reply");const failure=store({failUpdate:true});await assert.rejects(failure.service.reply(A,conversationA,{content:"Atomic"}));assert.equal(failure.state().messages.length,0);});
test("all status transitions preserve resolvedAt consistency and resolved replies are rejected",async()=>{const s=store();await s.service.setStatus(A,conversationA,{status:"RESOLVED"});assert.ok(s.state().conversations[0].resolvedAt instanceof Date);await assert.rejects(s.service.reply(A,conversationA,{content:"Not while resolved"}),validation.SupportInputError);for(const status of ["PENDING","OPEN"]){await s.service.setStatus(A,conversationA,{status});assert.equal(s.state().conversations[0].resolvedAt,null);}await s.service.reply(A,conversationA,{content:"Reopened"});});
test("list keyset pagination orders activity and IDs and never reads another tenant",async()=>{const s=store();s.edit(d=>{for(let i=0;i<29;i++)d.conversations.push({...d.conversations[0],id:randomUUID(),subject:"Paged",updatedAt:new Date(baseDate.getTime()+i*1000)});});const first=await s.service.list(A);assert.equal(first.items.length,25);assert.ok(first.next);const next=await s.service.list(A,{after:first.next});assert.equal(next.items.length,5);assert.equal(new Set([...first.items,...next.items].map(c=>c.id)).size,30);assert.ok(first.items.every(c=>c.workspaceId===A));assert.equal((await s.service.list(A,{status:"RESOLVED"})).items.length,0);assert.equal((await s.service.list(A,{query:"Customer B"})).items.length,0);});
test("message history returns latest 50 chronologically and paginates older messages",async()=>{const s=store();s.edit(d=>{for(let i=0;i<55;i++)d.messages.push({id:randomUUID(),workspaceId:A,conversationId:conversationA,senderType:"AGENT",content:String(i),createdAt:new Date(baseDate.getTime()+i*1000),memberSender:null});});const recent=await s.service.detail(A,conversationA);assert.equal(recent.messages.length,50);assert.equal(recent.messages[0].content,"5");assert.equal(recent.messages.at(-1).content,"54");const older=await s.service.detail(A,conversationA,recent.older);assert.equal(older.messages.length,5);assert.equal(older.messages[0].content,"0");});
test("invalid input and forged sender/role fields fail before any support writes",async()=>{const s=store();for(const input of [{content:" "},{content:"x".repeat(5001)},{content:"x\0"},{content:"ok",memberSenderId:memberB},{content:"ok",workspaceId:B},{content:"ok",senderType:"CUSTOMER"}])await assert.rejects(s.service.reply(A,conversationA,input),validation.SupportInputError);await assert.rejects(s.service.setStatus(A,conversationA,{status:"DELETED"}),validation.SupportInputError);await assert.rejects(s.service.createCustomer(A,{name:"X",email:"x@offline.invalid",role:"OWNER"}),validation.SupportInputError);assert.equal(s.state().messages.length,0);});
test("cursor validation rejects malformed payloads and accepts only date/UUID tuples",()=>{const value=encodeSupportCursor(baseDate,conversationA);assert.deepEqual(decodeSupportCursor(value),{date:baseDate,id:conversationA});for(const bad of ["bad","!",Buffer.from(JSON.stringify(["bad",conversationA])).toString("base64url"),"a".repeat(201)])assert.throws(()=>decodeSupportCursor(bad),validation.SupportInputError);});

test("AI context is read-only, recent, bounded, chronological and tenant scoped",async()=>{
 const s=store({role:"AGENT"});
 s.edit(d=>{
  for(let i=0;i<15;i++)d.messages.push({id:randomUUID(),workspaceId:A,conversationId:conversationA,senderType:"CUSTOMER",content:"x".repeat(2000),createdAt:new Date(baseDate.valueOf()+i)});
  d.messages.push({id:randomUUID(),workspaceId:B,conversationId:conversationB,senderType:"CUSTOMER",content:"OTHER TENANT SECRET",createdAt:new Date()});
 });
 const before=structuredClone(s.state());
 const context=await s.service.replyContext(A,conversationA);
 assert.equal(context.messages.length,12);assert.ok(context.messages.every(m=>m.content.length===1000&&!m.content.includes("OTHER TENANT")));
 assert.deepEqual(context.messages.map(m=>m.id),before.messages.slice(3,15).map(m=>m.id));
 assert.ok(context.messages.every(m=>Object.keys(m).sort().join(",")==="content,id,senderType"));
 assert.deepEqual(s.state(),before);
 for(const [workspace,id]of [[B,conversationB],[A,conversationB],[A,"invalid"]])await assert.rejects(s.service.replyContext(workspace,id),AccessDeniedError);
 const anon=store({anonymous:true});await assert.rejects(anon.service.replyContext(A,conversationA));assert.equal(anon.calls.length,0);
 for(const edit of [d=>{d.members[0].deactivatedAt=new Date()},d=>{d.users[0].deletedAt=new Date()},d=>{d.conversations[0].status="RESOLVED"}]){
  const bad=store();bad.edit(edit);await assert.rejects(bad.service.replyContext(A,conversationA),AccessDeniedError);
 }
});
