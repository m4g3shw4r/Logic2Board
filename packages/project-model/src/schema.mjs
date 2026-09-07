import {readFileSync} from "node:fs";
export const schema=JSON.parse(readFileSync(new URL("../../../schemas/ir-v1.schema.json",import.meta.url),"utf8"));
/** Validator for the small JSON Schema vocabulary used by the checked-in IR contract. */
export function assertSchema(value) {
  let nodes=0;
  const hasType=(v,t)=>t==="null"?v===null:t==="array"?Array.isArray(v):t==="object"?v!==null && typeof v==="object" && !Array.isArray(v):t==="integer"?Number.isInteger(v):typeof v===t;
  const visit=(v,s,path,depth)=>{
    if(++nodes>500000 || depth>128) throw new TypeError("IR exceeds schema validation limits");
    if(s.$ref) return visit(v,schema.$defs[s.$ref.split("/").at(-1)],path,depth+1);
    if(s.anyOf) {
      for(const option of s.anyOf) {try{visit(v,option,path,depth+1);return;}catch(error){if(/limits/.test(error.message))throw error;}}
      throw new TypeError(path+" has an invalid nullable value");
    }
    if(Object.hasOwn(s,"const") && v!==s.const) throw new TypeError(path+" must equal "+JSON.stringify(s.const));
    if(s.enum && !s.enum.includes(v)) throw new TypeError(path+" is outside its enum");
    if(s.type && !(Array.isArray(s.type)?s.type:[s.type]).some(t=>hasType(v,t)))throw new TypeError(path+" has the wrong type");
    if(typeof v==="number" && !Number.isFinite(v))throw new TypeError("Nonfinite IR number");
    if(s.minimum!==undefined && v<s.minimum)throw new TypeError(path+" below minimum");
    if(s.pattern && !new RegExp(s.pattern).test(v))throw new TypeError(path+" violates pattern");
    if(s.type==="array")v.forEach((item,i)=>visit(item,s.items,path+"["+i+"]",depth+1));
    if(s.type==="object") {
      for(const key of s.required??[])if(!Object.hasOwn(v,key))throw new TypeError(path+"."+key+" is required");
      for(const [key,rule] of Object.entries(s.properties??{}))if(Object.hasOwn(v,key))visit(v[key],rule,path+"."+key,depth+1);
    }
  };
  visit(value,schema,"design",0);
  return value;
}
