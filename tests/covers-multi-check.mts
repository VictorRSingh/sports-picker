import {readFileSync} from "node:fs";
import {parseCoversProps} from "../src/lib/coversProps.ts";
for(const name of ["onyeka-okongwu","stephon-castle","devin-vassell","neemias-queta","kris-murray"]){
 try{
 const r=parseCoversProps(readFileSync("/samples/"+name+".html","utf8"));
 console.log(JSON.stringify({name,event:r.event,markets:r.markets.length,main:r.mainLines.map(x=>[x.marketId,x.line,x.bookCount,x.totalBooks]),prolinePlus:r.prolinePlusListed}));
 }catch(e){console.log(JSON.stringify({name,error:String(e)}));}
}
