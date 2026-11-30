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
    ],[
      ['puppet',[0,55,31,27,45],[.23,54,25,32,46],[.43,32,16,36,29]],
      ['velvet',[.34,88,44,21,69],[.52,71,36,32,74],[.64,29,39,29,68],[.78,15,37,25,73]],
      ['leaves',[.64,83,58,31,52],[.82,60,54,36,57],[1,69,54,33,58]]
    ]
  ];
  const tall = [
    [
      ['cloud',[0,50,40,43,16],[.22,57,39,46,18],[.34,65,34,20,18]],
      ['velvet',[.22,89,30,23,72],[.42,60,48,77,98],[.60,49,47,77,98],[.73,13,47,29,85]],
      ['lamp',[.66,76,24,28,29],[.83,48,27,58,24],[1,48,27,56,24]]
    ],[
      ['lamp',[0,49,26,60,25],[.16,57,24,62,26],[.31,88,21,20,22]],
      ['velvet',[.21,13,43,27,79],[.35,51,47,90,86],[.55,45,42,70,83],[.70,14,48,27,72]],
      ['cloud',[.60,78,46,30,14],[.79,52,47,55,18],[1,52,48,55,19]]
    ],[
      ['cloud',[0,54,47,61,19],[.20,55,37,69,26],[.39,62,19,76,23]],
      ['sun',[.32,59,64,50,31],[.52,45,40,75,31],[.70,53,17,43,24]],
      ['gown',[.66,40,90,40,24],[.84,36,66,39,41],[1,35,65,36,45]]
    ],[
      ['gown',[0,36,64,36,43],[.20,28,60,44,54],[.36,13,44,25,48]],
      ['sun',[.26,79,63,30,39],[.50,63,76,51,37],[.72,68,69,57,46],[1,53,74,64,41]]
    ],[
      ['linen',[0,18,48,27,54],[.20,16,42,24,54],[.37,8,35,15,58]],
      ['sun',[.23,61,74,57,33],[.49,44,72,52,45],[.70,58,76,46,40]],
      ['lamp',[.57,53,35,27,29],[.76,51,32,37,28],[1,49,31,52,25]]
    ],[
      ['lamp',[0,51,29,49,26],[.18,53,27,53,27],[.31,64,19,32,18]],
      ['velvet',[.15,88,43,22,81],[.32,51,46,80,93],[.55,47,47,89,94],[.75,11,39,18,74]],
      ['puppet',[.68,76,49,45,41],[.84,57,42,48,43],[1,52,42,49,45]]
    ],[
      ['puppet',[0,51,42,49,43],[.19,51,37,52,43],[.40,56,23,60,41],[.54,74,11,33,23]],
      ['sun',[.39,60,72,44,38],[.59,59,66,56,40],[.72,56,76,47,38]],
      ['leaves',[.63,75,70,40,39],[.81,68,60,53,54],[1,72,57,49,50]]
    ]
  ];

  function at(path,t) {
    let end=2;
    while (end<path.length-1 && t>path[end][0]) end++;
    const a=path[end-1], b=path[end], u=Math.min(1,Math.max(0,(t-a[0])/(b[0]-a[0])));
    return a.slice(1).map((v,i)=>(v+(b[i+1]-v)*u)/100);
  }

  function paint(surfaces,source,index,time,portrait) {
    const paths=(portrait ? tall : wide)[index];
    const width=source.videoWidth || source.width, height=source.videoHeight || source.height;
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
      const slot=i%2, ctx=surfaces[slot], c=ctx.canvas;
      // Rounding the backing store up preserves source detail and avoids
      // reallocating a GPU surface for each small change in perspective.
      const bw=Math.ceil(sw/96)*96, bh=Math.ceil(sh/96)*96;
      if (c.width!==bw) c.width=bw;
      if (c.height!==bh) c.height=bh;
      ctx.drawImage(source,left,top,sw,sh,0,0,bw,bh);
      visible.push({slot,kind:path[0],left:left/width,top:top/height,w:sw/width,h:sh/height,alpha});
    });
    return visible;
  }
  return {paint};
})();
