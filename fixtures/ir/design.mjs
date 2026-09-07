import {createDesign,observation as o} from "../../packages/project-model/src/model.mjs";
const entity=id=>({id,provenance:[]});
const pin=(number,net)=>({...entity("pin-"+number),number:o(number),name:o(number),electricalType:o("passive"),net:o(net)});
const pad=(number,net)=>({...entity("pad-"+number),number:o(number),type:o("smd"),shape:o("rect"),position:o({x:0,y:0,rotation:null}),size:o({x:1,y:1}),layers:o(["F.Cu"]),net:o(net),pinFunction:o(null),pinType:o(null),ruleMetadata:o(null)});
export function pairedDesign() {
  const design=createDesign();
  design.schematic={...entity("schematic"),symbols:[{...entity("symbol-1"),reference:o("R1"),value:o("1k"),footprint:o("Generic:R_2Pad"),libraryId:o("Generic:R"),unit:o(1),onBoard:o(true),pins:[pin("1","SIGNAL"),pin("2","RETURN")],pinInventory:o(true),instances:[],ruleMetadata:o(null)}],
    nets:[{...entity("net-signal"),name:o("SIGNAL"),members:[{reference:o("R1"),pin:o("1"),provenance:[]}]},{...entity("net-return"),name:o("RETURN"),members:[{reference:o("R1"),pin:o("2"),provenance:[]}]}],
    connectivity:o(true),hierarchy:[],unknown:[]};
  design.board={...entity("board"),footprints:[{...entity("fp-1"),reference:o("R1"),value:o("1k"),libraryId:o("Generic:R_2Pad"),position:o({x:10,y:10,rotation:null}),placement:o("position_recorded","provisional"),layer:o("F.Cu"),attributes:o([]),schematicPath:o(null),pads:[pad("1","SIGNAL"),pad("2","RETURN")],ruleMetadata:o(null)}],
    nets:[{...entity("pcb-net-1"),code:o("1"),name:o("SIGNAL")},{...entity("pcb-net-2"),code:o("2"),name:o("RETURN")}],
    tracks:[],vias:[],zones:[],layers:[{...entity("layer-0"),ordinal:o(0),name:o("F.Cu"),type:o("signal")},{...entity("layer-1"),ordinal:o(1),name:o("Edge.Cuts"),type:o("user")}],
    outline:[{...entity("outline"),kind:"rect",start:o({x:0,y:0}),end:o({x:20,y:20}),mid:o(null),center:o(null),layer:o("Edge.Cuts"),raw:{token:"synthetic",text:"",provenance:[]}}],
    outlineComplete:true,thickness:o(1.6),ruleMetadata:o(null),unknown:[]};
  return design;
}
