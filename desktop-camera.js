// Each desktop passage is a pair of high-resolution paintings and a foreground
// cut from the original theatre film. Only the visible passage needs layers.
function createDesktopCamera() {
  const pivots = [[67,49],[64,46],[74,50],[70,46],[48,45],[53,52],[72,52],[57,50]];
  const plates = moves.map((name,index) => {
    const image = document.createElement('img');
    image.className = 'portal-plate' + (index===0 ? ' velvet' : '');
    image.alt = '';
    image.decoding = 'async';
    image.hidden = true;
    image.addEventListener('load',schedule);
    shade.before(image);
    return image;
  });
  const previousStyle = new WeakMap();
  function reset() {
    plates.forEach(plate => { plate.hidden = true; });
    previousBase = undefined;
    warmPair=-1;
    clearTimeout(warmTimer);
  }
  function draw(node,keys,progress,pivot,covered=false) {
    let i=1;
    while (i<keys.length-1 && progress>keys[i][0]) i++;
    const a=keys[i-1], b=keys[i];
    const t=clamp((progress-a[0])/(b[0]-a[0]));
    const value=a[1]+(b[1]-a[1])*t;
    const opacity=covered ? 0 : a[2]+(b[2]-a[2])*t;
    const previous=previousStyle.get(node);
    if (!previous || previous[0]!==value) {
      const scale=pivot ? value : 1;
      const x=pivot ? (50-pivot[0])*(scale-1) : value;
      const y=pivot ? (50-pivot[1])*(scale-1) : 0;
      node.style.transform='translate3d('+x+'%,'+y+'%,0) scale('+scale+')';
    }
    if (!previous || previous[1]!==opacity) node.style.opacity=String(opacity);
    previousStyle.set(node,[value,opacity]);
  }
  let previousBase, warmPair=-1, warmTimer;
  const roomKeys=[[-1,1,0],[-.76,1.01,0],[-.46,1.035,1],[0,1.065,1],[.18,1.09,1],[1,1.39,1]];
  const hallKeys=[[0,1,1],[1,1.36,1]];
  const portalKeys=[[.12,1,0],[.23,1.035,.36],[.38,1.13,1],[.51,1.27,1],[.66,1.58,.9],[.79,1.96,.38],[.9,2.23,0]];
  const velvetKeys=[[0,112,1],[.12,109,1],[.2,100,1],[.32,66,1],[.5,0,1],[.68,-66,1],[.8,-100,1],[.88,-109,1],[1,-112,1]];
  function warm(index,priority) {
    if (index<0 || index>=scenes.length) return;
    loadPainting(scenes[index],priority);
    const plate=plates[index];
    if (plate && !plate.hasAttribute('src')) {
      plate.fetchPriority = priority;
      plate.src='assets/theatre/portals/'+moves[index]+'.webp';
      plate.decode().then(schedule).catch(() => {});
    }
  }
  function render(view) {
    const pair=Math.min(scenes.length-2,Math.floor(view));
    const nearest=Math.round(view);
    warm(pair,'high');
    warm(pair+1,'high');
    if (warmPair!==pair) {
      warmPair=pair;
      clearTimeout(warmTimer);
      if (!navigator.connection?.saveData) {
        const prepareNeighbors=() => {
          if (warmPair!==pair || portraitLayout.matches || document.hidden) return;
          warm(pair+2,'low');
          warm(pair-1,'low');
        };
        warmTimer=setTimeout(() => {
          if (window.requestIdleCallback) requestIdleCallback(prepareNeighbors,{timeout:700});
          else prepareNeighbors();
        },120);
      }
    }
    const loaded = scene => scene.image.complete && scene.image.naturalWidth>1;
    const base = loaded(scenes[pair]) ? pair : previousBase;
    const incoming = loaded(scenes[pair+1]);
    if (base===pair) previousBase=pair;
    if (incoming && view-pair>.65) previousBase=pair+1;
    const fraction=view-pair;
    scenes.forEach((scene,i) => {
      const visible=i===pair || i===pair+1 || i===base;
      const ambient = visible && loaded(scene) && !reduced.matches;
      updateAmbient(scene,ambient,ambientFile(scene));
      if (scene.staged!==visible) {
        scene.staged=visible;
        scene.layer.style.visibility=visible ? 'visible' : 'hidden';
        scene.layer.classList.toggle('prepared',visible && !reduced.matches);
      }
      if (!visible) return;
      if (reduced.matches || (i===base && i!==pair)) {
        previousStyle.delete(scene.layer);
        scene.layer.style.transform='';
        scene.layer.style.opacity=String(Number(!reduced.matches || i===(loaded(scenes[nearest]) ? nearest : base)));
        scene.layer.style.zIndex=i===base && i!==pair ? '-1' : '';
      } else {
        if (scene.layer.style.zIndex) scene.layer.style.zIndex='';
        draw(scene.layer,i===0 ? hallKeys : roomKeys,view-i,pivots[i],i===pair && fraction>.55 && incoming);
      }
    });
    plates.forEach((plate,i) => {
      const fraction=view-i;
      const visible=i===pair && plate.complete &&
        plate.naturalWidth>0 && incoming && !reduced.matches;
      if (plate.hidden===visible) plate.hidden=!visible;
      if (visible) draw(plate,i===0 ? velvetKeys : portalKeys,fraction,i===0 ? null : pivots[i]);
    });
    releaseDistantMedia(nearest);
  }
  return {render,reset};
}
