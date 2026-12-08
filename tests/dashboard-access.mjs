import assert from "node:assert/strict";
import ts from "typescript";
import {readFileSync} from "node:fs";
const source=ts.transpileModule(readFileSync("src/permissions.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {canViewDashboard,resolveWorkspaceView,can}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
for(const role of ["Owner","Super Admin"]){assert.equal(canViewDashboard(role),true);assert.equal(can({role,permissions:"[]"},"dashboard"),true);assert.equal(resolveWorkspaceView("Dashboard",["Dashboard","Orders"],role),"Dashboard");}
for(const role of ["Admin","Live Seller","Warehouse","Accounting","Client Viewer","",undefined]){
 assert.equal(canViewDashboard(role),false);
 assert.equal(can({role,permissions:'["dashboard","owner"]'},"dashboard"),false);
 assert.equal(resolveWorkspaceView("Dashboard",["Dashboard","Orders"],role),"Orders");
 assert.equal(resolveWorkspaceView("Dashboard",["Dashboard"],role),"");
 assert.equal(resolveWorkspaceView("Orders",["Dashboard","Attendance"],role),"Attendance");
}
const workspace=readFileSync("app/workspace.tsx","utf8");
assert.ok(workspace.includes('label==="Dashboard"?owner:'));
assert.ok(workspace.includes('const dashboard=owner?<>'));
assert.ok(!workspace.includes('content[view]||dashboard'));
console.log("Owner and Super Admin dashboard access, restricted roles, and safe navigation tests passed.");
