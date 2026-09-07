import { finding } from "../../project-model/src/model.mjs";
export function validateStructure(design) {
  const findings=[];
  const add=(code,state,message,entity)=>findings.push(finding(code,state,message,"Repair or verify this field in KiCad before relying on the inventory.",entity?.id?[entity.id]:[],entity?.provenance??[]));
  const duplicate=(entities,field,code)=>{
    const seen=new Map();
    for(const entity of entities) {
      const value=field==="id"?entity.id:entity[field]?.value;
      if(value===null || value===undefined) continue;
      if(seen.has(value)) add(code,"conflicting","Duplicate "+field+": "+value,entity);
      seen.set(value,entity);
    }
  };
  const board=design.board;
  if(board) {
    duplicate(board.footprints,"id","duplicate_id");
    duplicate(board.layers,"name","duplicate_layer");
    duplicate(board.layers,"ordinal","duplicate_layer");
    duplicate(board.nets,"name","duplicate_net");
    duplicate(board.nets,"code","duplicate_net");
    const names=new Set(board.layers.map(l=>l.name.value));
    const layer=(field,entity)=>{
      if(!field || field.value===null) {add("missing_layer","unknown","Layer assignment is unavailable",entity);return;}
      const values=Array.isArray(field.value)?field.value:[field.value];
      if(!values.length) add("missing_layer","unknown","Layer assignment is empty",entity);
      for(const value of values) {
        if(value.includes("*")) {add("layer_pattern","unknown","Layer pattern requires native expansion: "+value,entity);continue;}
        if(!names.has(value)) add("undefined_layer","conflicting","Undefined layer "+value,entity);
      }
    };
    const positive=(field,entity,label)=>{
      if(!field || field.value===null) add("missing_geometry","unknown",label+" is unavailable",entity);
      else if(typeof field.value!=="number" || field.value<=0) add("invalid_geometry","blocked",label+" must be positive",entity);
    };
    const position=(field,entity)=>{
      if(!field?.value) add("missing_geometry","unknown","Required coordinates are unavailable",entity);
    };
    for(const fp of board.footprints) {
      layer(fp.layer,fp); position(fp.position,fp);
      duplicate(fp.pads,"id","duplicate_id");
      for(const pad of fp.pads) {layer(pad.layers,pad);position(pad.position,pad); if(pad.size.value && (pad.size.value.x<=0 || pad.size.value.y<=0)) add("invalid_geometry","blocked","Pad size must be positive",pad);}
    }
    for(const track of board.tracks) {layer(track.layer,track);positive(track.width,track,"Track width");position(track.start,track);position(track.end,track);if(track.kind==="arc") position(track.mid,track);}
    for(const via of board.vias) {layer(via.layers,via);position(via.position,via);positive(via.size,via,"Via size");positive(via.drill,via,"Via drill");if(via.size.value!==null && via.drill.value!==null && via.drill.value>=via.size.value) add("invalid_geometry","blocked","Via drill must be smaller than via size",via);}
    for(const zone of board.zones) layer(zone.layers,zone);
  }
  if(design.schematic) {
    duplicate(design.schematic.symbols,"id","duplicate_id");
    duplicate(design.schematic.nets,"name","duplicate_net");
  }
  return findings;
}
