import assert from "node:assert/strict";
import {mkdirSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {resolve} from "node:path";
import {build} from "esbuild";
import {JSDOM} from "jsdom";

// Render the production workspace against in-memory records. Auth, persistence
// and maps are the only boundaries replaced; no production services are called.
const dom=new JSDOM("<!doctype html><html><body></body></html>",{url:"http://localhost/",pretendToBeVisual:true});
for(const key of ["window","document","navigator","localStorage","HTMLElement","HTMLInputElement","MutationObserver","Node","getComputedStyle"]){
 Object.defineProperty(globalThis,key,{value:typeof dom.window[key]==="function"&&key==="getComputedStyle"?dom.window[key].bind(dom.window):dom.window[key],configurable:true});
}
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const owner={id:"eggsy9tv@gmail.com",email:"eggsy9tv@gmail.com",name:"Audit owner",role:"Owner",permissions:[],active:1};
const user={uid:"audit-only",email:owner.email,emailVerified:true};
const harness=globalThis.__summerWorkspaceAudit={auth:{currentUser:user},user,state:null,actions:[],emit:null};
const mocks={
 auth:'export const onAuthStateChanged=(auth,cb)=>{queueMicrotask(()=>cb(auth.currentUser));return()=>{}};export const signOut=async()=>{};',
 client:'export const auth=globalThis.__summerWorkspaceAudit.auth;',
 state:'export async function readState(){return globalThis.__summerWorkspaceAudit.state}export function listenState(user,cb){const h=globalThis.__summerWorkspaceAudit;h.emit=cb;queueMicrotask(()=>cb(h.state));return()=>{h.emit=null}}',
 actions:'export async function act(user,action,body){globalThis.__summerWorkspaceAudit.actions.push({action,body});return {ok:true}}',
 access:'export const requestWorkspaceAccess=async()=>{};export const reviewPasswordRequest=async()=>{};',
 map:'export default function CustomerMap(){return null}export function ShippingPinLink(){return null}',
 login:'export default function Login(){return null}',
};
mkdirSync("work/ui-audit",{recursive:true});
await build({entryPoints:["app/workspace.tsx"],outfile:"work/ui-audit/workspace.mjs",bundle:true,platform:"node",format:"esm",packages:"external",jsx:"automatic",plugins:[{
 name:"workspace-test-boundaries",setup(b){
  const aliases=new Map([["firebase/auth","auth"],["./firebase-client","client"],["../src/state","state"],["../src/actions","actions"],["../src/account-access","access"],["./customer-map","map"],["./login","login"]]);
  b.onResolve({filter:/^(firebase\/auth|\.\.?\/)/},args=>aliases.has(args.path)&&args.importer.endsWith("app/workspace.tsx")?{path:aliases.get(args.path),namespace:"audit-boundary"}:undefined);
  b.onLoad({filter:/.*/,namespace:"audit-boundary"},args=>({contents:mocks[args.path],loader:"js"}));
 }
}]});
const React=await import("react");
const {render,screen,within,fireEvent,waitFor,cleanup}=await import("@testing-library/react");
const {default:Workspace}=await import(pathToFileURL(resolve("work/ui-audit/workspace.mjs")));
const now=new Date(),stamp=now.toISOString(),day=offset=>new Date(now.getTime()+offset*86400000).toISOString().slice(0,10);
const peso=value=>new Intl.NumberFormat("en-PH",{style:"currency",currency:"PHP",maximumFractionDigits:2}).format(value);
function fixture(role="Owner"){
 const order=(id,total,paid=0,extras={})=>({id,ref:"SUM-"+id,customer_id:"buyer",channel:"Direct PM",payment_mode:"Cash",status:"Confirmed",total,verified_total:paid,pending_total:0,shipping_fee:0,discount:0,seller:owner.email,created_at:stamp,tracking:"",courier:"",stock_restored:0,...extras});
 const orders=[order("RES",1500,500,{reservation_id:"reservation"}),order("FOUR",2000,0,{payment_mode:"COD",tracking:"FIRST",tracking_numbers:["FIRST","SECOND","THIRD","FOURTH"]}),order("COD",1000,200,{customer_id:"cod-buyer",payment_mode:"COD",status:"Delivered",tracking:"COD-FIRST",tracking_numbers:["COD-FIRST","COD-SECOND"],courier:"Courier"}),order("OLD",500,0,{created_at:"2020-01-01T00:00:00Z"}),order("LIVE",16000,0,{channel:"Live selling"})];
 for(const [id,paid,due] of [["UNPAID",0,day(2)],["PARTIAL",250,day(2)],["FULL",1000,day(-2)],["OVERDUE",0,day(-2)]])orders.push(order(id,1000,paid,{payment_mode:"Pay later",collectible:{released_at:day(-3),due_at:due,remarks:"Pay-later remarks"}}));
 const quantities={RES:3,FOUR:4,COD:2,OLD:1,LIVE:32};
 return {me:{...owner,role},products:[{id:"KIDS",code:"KIDS",name:"Kidswear mix",category:"Boxes",supplier:"",stock:10,capital:200,price:500,low_at:1}],customers:[{id:"buyer",name:"Buyer",facebook:"Buyer FB",phone:"09000000000",address:"Fixture address"},{id:"cod-buyer",name:"COD buyer",facebook:"COD FB"}],orders,items:orders.map(o=>({id:"item-"+o.id,order_id:o.id,product_id:"KIDS",code:"KIDS",name:"Kidswear mix",quantity:quantities[o.id]||2,price:500,freebie:0})),reservations:[{id:"reservation",ref:"RES-CONFIRMED",customer_id:"buyer",order_id:"RES",status:"Confirmed",total:1500,down_payment:200,verified_total:200,created_at:stamp,reserved_until:day(2),lines:[{product_id:"KIDS",code:"KIDS",quantity:3,price:500}]},{id:"held",ref:"RES-HELD",customer_id:"buyer",order_id:"held-future",status:"Held",total:500,down_payment:0,verified_total:0,created_at:stamp,reserved_until:"Pending release date",channel:"Direct PM",payment_mode:"Cash",lines:[{product_id:"KIDS",code:"KIDS",quantity:1,price:500,allocated_quantity:1}]}],payments:[{id:"initial",order_id:"RES",amount:200,status:"Verified",is_down_payment:1,method:"GCash"},{id:"additional",order_id:"RES",amount:300,status:"Verified",method:"Cash"},{id:"partial",order_id:"PARTIAL",amount:250,status:"Verified",method:"GCash"}],cod:[{id:"COD",order_id:"COD",expected:800,remitted_total:300}],remittances:[{id:"remit",cod_id:"COD",amount:300,deduction:0}],members:[],concerns:[],expenses:[],returns:[],audit:[],tasks:[]};
}
async function mount(role="Owner"){
 cleanup();harness.state=fixture(role);harness.actions=[];
 await React.act(async()=>{render(React.createElement(Workspace))});
 await screen.findByRole("button",{name:"Orders",exact:true});
}
function nav(name){fireEvent.click(screen.getByRole("button",{name,exact:true}));}
function tableRows(){return within(document.querySelector("main table")).getAllByRole("row").slice(1);}
function rowFor(text){return tableRows().find(r=>r.textContent.includes(text));}
function labels(expected){for(const name of expected)assert.ok(screen.getByRole("columnheader",{name,exact:true}),name);}
function fill(label,value){fireEvent.change(screen.getByLabelText(label),{target:{value}});}
function close(){fireEvent.click(within(screen.getByRole("dialog").querySelector(".modfoot")).getByRole("button",{name:"Close",exact:true}));}
const seenWarnings=new Set();const originalError=console.error;
console.error=(...args)=>{if(String(args[0]).includes('unique "key"')){seenWarnings.add("Existing table-cell key warning");return}originalError(...args)};
try {
 await mount();nav("Dashboard");
 assert.ok(screen.getByText("Total Inventory Cost").closest(".metric").textContent.includes(peso(2000)));
 await React.act(async()=>{harness.state={...harness.state,products:[{...harness.state.products[0],stock:8}]};harness.emit(harness.state)});
 assert.ok(screen.getByText("Total Inventory Cost").closest(".metric").textContent.includes(peso(1600)));
 nav("Inventory");labels(["Available","Capital","Profit"]);assert.equal(screen.queryByText(/Incoming/i),null);
 assert.ok(rowFor("Kidswear mix").textContent.includes(peso(2400)));
 console.log("UI: live inventory cost, stock refresh, profit formula and removal of Incoming passed.");

 await mount();nav("Orders");
 fill("Order status","Delivered");assert.equal(tableRows().length,1);assert.ok(rowFor("SUM-COD"));
 fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));fill("Order date from",day(-1));assert.equal(rowFor("SUM-OLD"),undefined);
 fireEvent.click(screen.getByRole("button",{name:"Clear filters"}));fill("Sort by order date","Oldest first");assert.ok(tableRows()[0].textContent.includes("SUM-OLD"));
 fireEvent.click(within(rowFor("SUM-RES")).getByRole("button",{name:"Edit",exact:true}));assert.ok(screen.getByRole("dialog",{name:"Edit order"}));fill("Boxes","4");close();
 fireEvent.click(screen.getByRole("button",{name:"Create order",exact:true}));
 fill("Customer","buyer");fill("Product 1","KIDS");fill("Boxes","4");fill("Payment mode","Split Payment");
 fill("Payment method 1","GCash");fill("Amount 1","500");fireEvent.click(screen.getByRole("button",{name:"Add payment method"}));fill("Payment method 2","Cash");fill("Amount 2","500");
 fill("Payment date 1",day(-2));fill("Payment time 1 (PHT)","08:15");fill("Payment date 2",day(-1));fill("Payment time 2 (PHT)","16:45");
 assert.equal(screen.queryByLabelText("Payment date"),null);assert.equal(screen.queryByLabelText("Payment time (PHT)"),null);
 const orderDialog=screen.getByRole("dialog");assert.ok(within(orderDialog).getByText("Balance after verification").parentElement.textContent.includes(peso(1000)));
 fireEvent.click(within(orderDialog).getByRole("button",{name:"Save",exact:true}));await waitFor(()=>assert.equal(harness.actions.length,1));await waitFor(()=>assert.equal(screen.queryByRole("dialog"),null));
 assert.equal(harness.actions[0].action,"order");assert.equal(harness.actions[0].body.paymentParts.length,2);assert.ok(harness.actions[0].body.requestId);
 assert.equal(harness.actions[0].body.paymentParts[0].paymentDate,day(-2));assert.equal(harness.actions[0].body.paymentParts[0].paymentTime,"08:15");assert.equal(harness.actions[0].body.paymentParts[1].paymentDate,day(-1));assert.equal(harness.actions[0].body.paymentParts[1].paymentTime,"16:45");
 console.log("UI: order editing, inclusive date/status filters, date sorting, split methods, totals and submit payload passed.");

 await mount();nav("Reservations");labels(["Total order amount","Initial down payment","Additional payment","Remaining balance","Payment status"]);
 let row=rowFor("RES-CONFIRMED"),cells=within(row).getAllByRole("cell");
 assert.ok(cells[4].textContent.includes(peso(1500)));assert.ok(cells[5].textContent.includes(peso(200)));assert.equal(cells[6].textContent,peso(300));assert.equal(cells[7].textContent,peso(1000));
 fireEvent.click(within(row).getByRole("button",{name:"Add payment"}));assert.equal(screen.getByLabelText("Order").value,"RES");close();
 fireEvent.click(within(rowFor("RES-HELD")).getByRole("button",{name:"Edit",exact:true}));assert.ok(screen.getByRole("dialog",{name:"Edit reservation"}));assert.equal(screen.getByLabelText("Boxes").value,"1");close();
 console.log("UI: reservation editing, five payment fields, deposit/additional amounts and payment entry linked to the existing order passed.");

 await mount();nav("Collectibles");labels(["Customer / order","Date released","Item code / box type","Quantity","Total amount","Amount paid","Remaining balance","Payment due date","Payment method","Payment status","Remarks","Actions"]);
 assert.equal(tableRows().length,4);for(const status of ["Unpaid","Partially Paid","Fully Paid","Overdue"])assert.ok(screen.getByText(status,{exact:true}));
 assert.ok(screen.getByText("Total Outstanding Collectibles").closest(".metric").textContent.includes(peso(2750)));
 await React.act(async()=>{harness.state={...harness.state,orders:harness.state.orders.map(o=>o.id==="PARTIAL"?{...o,verified_total:500}:o),payments:[...harness.state.payments,{id:"later-verified",order_id:"PARTIAL",amount:250,status:"Verified",method:"Cash"}]};harness.emit(harness.state)});
 assert.ok(screen.getByText("Total Outstanding Collectibles").closest(".metric").textContent.includes(peso(2500)));
 assert.equal(within(rowFor("SUM-PARTIAL")).getAllByRole("cell")[6].textContent,peso(500));
 fireEvent.click(within(rowFor("SUM-PARTIAL")).getByRole("button",{name:"Update payment"}));assert.equal(screen.getByLabelText("Order").value,"PARTIAL");close();
 fireEvent.click(within(rowFor("SUM-UNPAID")).getByRole("button",{name:"Edit",exact:true}));assert.ok(screen.getByLabelText("Payment due date"));assert.ok(screen.getByLabelText("Remarks"));close();
 fireEvent.click(screen.getByRole("button",{name:"Release pay-later boxes"}));fill("Customer","buyer");fill("Product 1","KIDS");fill("Boxes","1");fill("Payment due date",day(2));fill("Amount received (PHP)","200");fill("Payment method","Cash");
 fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Save",exact:true}));await waitFor(()=>assert.equal(harness.actions.length,1));await waitFor(()=>assert.equal(screen.queryByRole("dialog"),null));
 assert.equal(harness.actions[0].action,"order");assert.equal(harness.actions[0].body.paymentMode,"Pay later");
 console.log("UI: all Collectibles fields, four statuses, outstanding total, editing, payment entry and release through Orders passed.");

 await mount();nav("Performance");fireEvent.change(screen.getByDisplayValue("Last 7 days"),{target:{value:"all"}});labels(["Sales channel","Item code","Box type","Boxes sold"]);
 assert.ok(tableRows().some(r=>r.textContent.includes("Live selling")&&r.textContent.includes("KIDS")&&r.textContent.includes("32")));
 nav("Concerns");fireEvent.click(screen.getByRole("button",{name:"Log concern"}));let dialog=screen.getByRole("dialog");
 assert.ok(within(dialog).getByLabelText("Facebook name"));assert.equal(within(dialog).queryByLabelText("Customer"),null);assert.equal(within(dialog).queryByLabelText("Order"),null);close();
 nav("Orders");fireEvent.click(within(rowFor("SUM-FOUR")).getByRole("button",{name:"Update shipment"}));assert.equal(screen.getByLabelText("Tracking numbers — one per box").value,"FIRST\nSECOND\nTHIRD\nFOURTH");close();
 console.log("UI: screenshot requirements for channel/code performance, Facebook-name-only concerns and four independent tracking numbers passed.");

 nav("Customers");cells=within(rowFor("COD buyer")).getAllByRole("cell");assert.equal(cells[4].textContent,peso(500),"COD remittance must be deducted exactly once");
 nav("COD Tracking");const search=screen.getByPlaceholderText("Search order, courier or tracking");search.focus();fireEvent.change(search,{target:{value:"COD-SECOND"}});
 assert.equal(tableRows().length,1);assert.ok(rowFor("SUM-COD"));assert.ok(document.activeElement===screen.getByPlaceholderText("Search order, courier or tracking"),"Search must keep focus while typing");
 console.log("UI: customer COD balance, secondary-tracking search and search focus passed.");

 await mount();nav("Payments");
 fireEvent.click(within(rowFor("300.00")).getByRole("button",{name:"Edit",exact:true}));
 assert.equal(screen.getByLabelText("Amount received").value,"300");
 fill("Amount received","1400");fill("Method","Bank transfer");fill("Payment reference","Correct receipt");fill("Reason for editing","Receipt amount corrected");
 assert.ok(screen.getByText("Overpayment after correction").parentElement.textContent.includes(peso(100)));
 fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Save",exact:true}));
 await waitFor(()=>assert.equal(harness.actions.length,1));await waitFor(()=>assert.equal(screen.queryByRole("dialog"),null));
 assert.equal(harness.actions[0].action,"editPayment");assert.equal(harness.actions[0].body.paymentId,"additional");assert.equal(harness.actions[0].body.amount,"1400");assert.equal(harness.actions[0].body.revision,0);assert.ok(harness.actions[0].body.requestId);
 harness.state={...harness.state,orders:harness.state.orders.map(o=>o.id==="RES"?{...o,verified_total:1600,status:"Paid"}:o),payments:harness.state.payments.map(p=>p.id==="additional"?{...p,amount:1400,method:"Bank transfer",revision:1,edited_at:stamp,edited_by:owner.email,edit_reason:"Receipt amount corrected"}:p)};
 await React.act(async()=>harness.emit(harness.state));
 assert.ok(screen.getByText("Verified overpayments").closest(".metric").textContent.includes(peso(100)));
 nav("Orders");assert.ok(rowFor("SUM-RES").textContent.includes("Overpayment "+peso(100)));
 fireEvent.click(within(rowFor("SUM-RES")).getByRole("button",{name:"Add payment",exact:true}));
 fill("Amount received","50");fill("Method","Cash");
 assert.ok(screen.getByText("Overpayment after verification").parentElement.textContent.includes(peso(150)));
 fireEvent.click(screen.getByRole("checkbox",{name:"Split Payment"}));fill("Payment method 1","GCash");fill("Amount 1","50");
 fireEvent.click(screen.getByRole("button",{name:"Add payment method"}));assert.equal(screen.getByLabelText("Payment method 2").required,false);assert.equal(screen.getByLabelText("Amount 2").required,false);
 const date2=screen.getByLabelText("Payment date 2").value;fill("Payment date 1",day(-3));fill("Payment time 1 (PHT)","09:00");assert.equal(screen.getByLabelText("Payment date 2").value,date2);
 fill("Payment method 2","Cash");fill("Amount 2","25");fill("Payment date 2",day(-1));fill("Payment time 2 (PHT)","17:30");
 fireEvent.click(screen.getByRole("button",{name:"Add payment method"}));assert.equal(screen.getByLabelText("Payment date 3").required,false);
 assert.equal(screen.queryByLabelText("Payment date"),null);
 fireEvent.click(within(screen.getByRole("dialog")).getByRole("button",{name:"Save",exact:true}));
 await waitFor(()=>assert.equal(harness.actions.length,2));await waitFor(()=>assert.equal(screen.queryByRole("dialog"),null));
 assert.equal(harness.actions[1].action,"payment");assert.equal(harness.actions[1].body.paymentParts[0].paymentDate,day(-3));assert.equal(harness.actions[1].body.paymentParts[0].paymentTime,"09:00");assert.equal(harness.actions[1].body.paymentParts[1].paymentDate,day(-1));assert.equal(harness.actions[1].body.paymentParts[1].paymentTime,"17:30");
 nav("Reservations");fireEvent.click(screen.getByRole("button",{name:"New reservation",exact:true}));fill("Payment mode","Split Payment");assert.ok(screen.getByLabelText("Payment date 1"));assert.ok(screen.getByLabelText("Payment time 1 (PHT)"));assert.equal(screen.queryByLabelText("Payment date"),null);close();
 nav("Collectibles");assert.ok(within(rowFor("SUM-FULL")).getByRole("button",{name:"Update payment",exact:true}));
 console.log("UI: payment editing and audit fields, live overpayment totals, zero-balance payment entry, unused split rows and independent split receipt dates/times passed.");

 await mount("Super Admin");nav("Inventory");labels(["Capital","Profit"]);
 await mount("Client Viewer");assert.equal(screen.queryByRole("button",{name:"Dashboard",exact:true}),null);assert.equal(screen.queryByRole("button",{name:"Collectibles",exact:true}),null);nav("Inventory");assert.equal(screen.queryByRole("columnheader",{name:"Capital",exact:true}),null);assert.equal(screen.queryByRole("columnheader",{name:"Profit",exact:true}),null);
 console.log("UI: Owner/Super Admin financial access and Client Viewer restrictions passed.");
} finally {cleanup();dom.window.close();console.error=originalError;delete globalThis.__summerWorkspaceAudit;}
