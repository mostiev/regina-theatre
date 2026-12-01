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
  // Track the features that remain inside the narrow camera window. Coordinates
  // still refer to the full HD negative, including the velvet crossing the lens.
  const portraitCues = [
    [wide[0][0],['velvet',[.25,78,89,43,26],[.43,65,49,57,102],[.62,53,48,59,100],
      [.75,44,38,55,86],[.83,26,34,48,78]],wide[0][2]],
    [wide[1][0],['velvet',[.20,56,42,32,79],[.30,54,42,34,85],[.41,57,43,51,90],
      [.55,27,43,43,83],[.72,15,44,29,82]],['cloud',[.46,64,31,35,28],[.57,65,28,39,29],[1,66,29,42,29]]],
    [wide[2][0],['velvet',[.38,49,43,57,85],[.55,58,48,52,92],[.73,67,38,42,73]],
      ['sun',[.60,77,54,20,47],[.79,75,55,21,43],[1,69,57,22,45]]],
    [['sun',[0,67,56,23,42],[.24,68,52,28,47],[.50,65,54,31,55]],wide[3][1]],
    [['sun',[0,48,75,30,32],[.23,47,75,33,36],[.46,54,71,36,40]],wide[4][1],wide[4][2]],
    [wide[5][0],['sun',[.45,61,76,26,31],[.66,44,72,39,42],[.76,55,76,35,32],
      [.86,60,66,31,35]],wide[5][2]],
    [wide[6][0],['velvet',[.30,67,31,26,38],[.41,68,29,30,53],[.52,71,36,32,74],
      [.64,52,40,40,88],[.73,44,42,33,80],[.80,20,35,29,68]],wide[6][2]]
  ];
  function at(path,t) {
    let end=2;
    while (end<path.length-1 && t>path[end][0]) end++;
    const a=path[end-1], b=path[end], u=Math.min(1,Math.max(0,(t-a[0])/(b[0]-a[0])));
    return a.slice(1).map((v,i)=>(v+(b[i+1]-v)*u)/100);
  }

  function paint(surfaces,source,index,time,portrait) {
    const paths=(portrait ? portraitCues : wide)[index];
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
