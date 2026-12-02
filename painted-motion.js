// Centres and extents are percentages of the actual camera negative. Every
// row follows one visible feature from its entrance to its exit from the shot.
const paintedMotion = (() => {
  const wide = [
    [
      ['cloud', [0,68,37,35,26],[.22,70,36,36,26],[.35,81,28,25,20]],
      ['velvet',[.25,78,89,43,26],[.43,65,49,57,102],[.62,53,48,59,100],[.79,14,40,28,89]],
      ['lamp',[.69,86,27,20,23],[.83,77,30,28,39],[1,77,29,32,38]]
    ],[
      ['lamp',[0,77,29,33,41],[.25,81,22,32,39],[.36,92,22,19,27]],
      ['velvet',[.28,12,43,24,82],[.41,64,40,48,90],[.55,26,43,44,80],[.72,15,44,29,82]],
      ['cloud',[.52,70,28,32,27],[.74,70,29,41,30],[1,66,29,42,29]]
    ],[
      ['cloud',[0,65,29,41,26],[.36,76,31,35,26],[.51,89,29,20,23]],
      ['velvet',[.38,31,45,55,88],[.55,40,46,68,92],[.70,17,42,34,83]],
      ['gown',[.67,94,70,15,45],[.82,38,65,27,51],[1,18,64,25,55]]
    ],[
      ['gown',[0,19,62,26,59],[.20,21,62,29,65],[.41,19,65,33,67],[.52,9,54,15,70]],
      ['sun',[.40,65,66,28,38],[.54,63,64,34,53],[.73,51,74,45,38],[1,45,74,48,35]]
    ],[
      ['linen',[0,15,45,24,65],[.29,13,41,22,65],[.46,7,38,14,67]],
      ['sun',[.32,63,70,36,35],[.58,57,65,43,59],[.74,48,81,49,31]],
      ['lamp',[.67,68,27,24,36],[.78,54,24,30,31],[1,55,24,32,32]]
    ],[
      ['lamp',[0,56,24,34,32],[.31,57,20,28,28],[.53,57,33,19,28],[.65,48,15,22,30]],
      ['sun',[.45,61,76,26,31],[.66,44,72,39,42],[.78,21,66,33,44]],
      ['puppet',[.72,91,37,17,41],[.83,64,32,23,44],[1,54,29,26,46]]
    ]
  ];
  function at(path,t) {
    let end=2;
    while (end<path.length-1 && t>path[end][0]) end++;
    const a=path[end-1], b=path[end], u=Math.min(1,Math.max(0,(t-a[0])/(b[0]-a[0])));
    return a.slice(1).map((v,i)=>(v+(b[i+1]-v)*u)/100);
  }

  function cues(index,time,width,height) {
    const paths=wide[index];
    const visible=[];
    paths.forEach((path,i)=>{
      const start=path[1][0], end=path.at(-1)[0];
      if (time<start || time>end) return;
      const fadeIn=i ? (time-start)/Math.max(.001,paths[i-1].at(-1)[0]-start) : 1;
      const fadeOut=i+1<paths.length ? (end-time)/Math.max(.001,end-paths[i+1][1][0]) : 1;
      const alpha=Math.max(0,Math.min(1,fadeIn,fadeOut));
      if (!alpha) return;
      const [x,y,w,h]=at(path,time);
      const left=Math.max(0,Math.round((x-w/2)*width)), top=Math.max(0,Math.round((y-h/2)*height));
      const sw=Math.min(width-left,Math.round(w*width)), sh=Math.min(height-top,Math.round(h*height));
      visible.push({slot:i%2,kind:path[0],left:left/width,top:top/height,w:sw/width,h:sh/height,alpha});
    });
    return visible;
  }
  function paint(surfaces,source,details) {
    const width=source.videoWidth || source.width, height=source.videoHeight || source.height;
    for (const cue of details) {
      const sw=Math.round(cue.w*width), sh=Math.round(cue.h*height);
      const ctx=surfaces[cue.slot], canvas=ctx.canvas;
      const bw=Math.ceil(sw/96)*96, bh=Math.ceil(sh/96)*96;
      if (canvas.width!==bw) canvas.width=bw;
      if (canvas.height!==bh) canvas.height=bh;
      ctx.drawImage(source,Math.round(cue.left*width),Math.round(cue.top*height),sw,sh,0,0,bw,bh);
    }
  }
  return {paint,cues};
})();
