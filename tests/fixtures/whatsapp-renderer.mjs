import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";
import * as catalogue from "../../src/lib/website-templates.ts";
const require = createRequire(import.meta.url);
const exports = {};
new Function("require", "exports", ts.transpileModule(readFileSync(new URL("../../src/components/whatsapp/website-whatsapp.tsx", import.meta.url), "utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText)((name) => {
  if (name === "@/lib/website-templates") return catalogue;
  if (name === "@/components/features/product-capabilities") return {useProductCapabilities:()=>({whatsappClickToChat:true})};
  if (name.endsWith(".module.css")) return {__esModule:true,default:new Proxy({}, {get:(_,key)=>String(key)})};
  return require(name);
}, exports);
export default exports;
