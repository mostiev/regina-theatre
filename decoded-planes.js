// Safari may expose hardware-decoded HD frames as NV12. Reading the original
// luma/chroma planes avoids a synchronous canvas-to-RGBA conversion on scroll.
function decodedPlanes() {
  let spare=null, ready=null, busy=false, sequence=0;
  function clear() {
    sequence++;
    if(ready)spare=ready.bytes;
    ready=null;
  }
  return {
    capture(source,point,frame) {
      clear();
      const {width,height}=source;
      const color=frame.colorSpace, rect=frame.visibleRect;
      if(busy || frame.format!=='NV12' || color?.matrix!=='bt709' || color.primaries!=='bt709' ||
        color.transfer!=='iec61966-2-1' || typeof color.fullRange!=='boolean' ||
        !rect || rect.width!==width || rect.height!==height || width%2 || height%2)return;
      const id=sequence, lumaSize=width*height, size=lumaSize*3/2;
      const bytes=spare?.length===size ? spare : new Uint8Array(size);
      spare=null;
      const layout=[{offset:0,stride:width},{offset:lumaSize,stride:width}];
      busy=true;
      let copy;
      try { copy=frame.copyTo(bytes,{rect,layout}); }
      catch { spare=bytes; busy=false; return; }
      copy.then(parts=>{
        if(id===sequence && parts.length===2 && parts[0].offset===0 && parts[0].stride===width &&
            parts[1].offset===lumaSize && parts[1].stride===width){
          ready={source,point,bytes,lumaSize,fullRange:color.fullRange};
        }else spare=bytes;
      }).catch(()=>{spare=bytes;}).finally(()=>{busy=false;});
    },
    take(source,point) {
      if(ready?.source!==source || ready.point!==point)return null;
      const planes=ready;
      clear();
      return planes;
    },
    clear,
    trim(){clear();spare=null;}
  };
}
