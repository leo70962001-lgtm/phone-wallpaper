// Adapt glass-phone/js/lens.js to the decoded transparent dog frame.
// Precompute the rounded-square surface once, then sample only under the icons.
const N = 56;
function lensMap(depth, thick) {
  const map = [];
  for (let y=0; y<N; y++) for (let x=0; x<N; x++) {
    const px=x+.5-N/2, py=y+.5-N/2, radius=N*.28;
    const dx=Math.max(Math.abs(px)-N/2+radius,0);
    const dy=Math.max(Math.abs(py)-N/2+radius,0);
    const dist=Math.hypot(dx,dy), t=radius-dist;
    if (t<0) continue;
    const u=Math.max(0,1-t/(N*.22));
    const slope=Math.min(60,u**3*Math.max(1-u**4,.0001)**(-.75));
    const angle=Math.atan(slope);
    const bend=Math.tan(angle-Math.asin(Math.sin(angle)/1.5));
    // Rounded bevel on a slab of glass. Trace from the front to its flat back.
    // The corner normal is radial, while the centre has a shallow convex dome.
    const bevel=N*.18;
    const sinA=Math.max(0,1-t/bevel);
    const cosA=Math.sqrt(1-sinA*sinA);
    const slab=.075+.21*depth-bevel/N*(1-cosA)*depth;
    const displacement=slab*Math.tan(Math.asin(sinA)-Math.asin(sinA/1.5));
    const off=(thick ? displacement*depth : bend*depth*.27)/(dist||1);
    map.push(y*N+x, .5+px/N*(1-.09*depth)-Math.sign(px)*dx*off,
      .5+py/N*(1-.09*depth)-Math.sign(py)*dy*off);
  }
  return new Float32Array(map);
}

export function createPetLens(panel,movie) {
  const tiles = [...panel.querySelectorAll('.petActions button,footer button')].map(button=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=N;
    canvas.className='petLens';
    canvas.setAttribute('aria-hidden','true');
    button.prepend(canvas);
    const ctx=canvas.getContext('2d'), image=ctx.createImageData(N,N);
    return {canvas,ctx,image,pixels:new Uint32Array(image.data.buffer)};
  });
  let map, depth, frame, thick;
  function draw(next=frame) {
    frame=next;
    if (!panel.open) return;
    const amount=Number(panel.style.getPropertyValue('--pet-depth'));
    const slab=panel.classList.contains('thickGlass');
    if (depth!==amount || thick!==slab) {
      depth=amount;
      thick=slab;
      map=lensMap(depth,thick);
    }
    const src=movie.getBoundingClientRect(), box=panel.getBoundingClientRect();
    const rects=tiles.map(tile=>tile.canvas.getBoundingClientRect());
    const data=frame && new Uint32Array(frame.data.buffer);
    for (let i=0;i<tiles.length;i++) {
      const r=rects[i], {ctx,image,pixels}=tiles[i];
      if (!r.width) continue;
      const tile=tiles[i], x0=Math.round(box.left-r.left), y0=Math.round(box.top-r.top);
      if (tile.x!==x0 || tile.y!==y0) {
        tile.x=x0; tile.y=y0;
        tile.canvas.style.setProperty('--lens-x',x0+'px');
        tile.canvas.style.setProperty('--lens-y',y0+'px');
      }
      if (!data || !amount || !src.width || r.bottom<src.top || r.left>src.right || r.right<src.left) {
        ctx.clearRect(0,0,N,N);
        continue;
      }
      const x=(r.left-src.left)*frame.width/src.width, y=(r.top-src.top)*frame.height/src.height;
      const w=r.width*frame.width/src.width, h=r.height*frame.height/src.height;
      for(let j=0;j<map.length;j+=3) {
        const sx=Math.floor(x+w*map[j+1]), sy=Math.floor(y+h*map[j+2]);
        pixels[map[j]]=sx<0 || sx>=frame.width || sy<0 || sy>=frame.height ? 0 : data[sy*frame.width+sx];
      }
      ctx.putImageData(image,0,0);
    }
  }
  new ResizeObserver(()=>draw()).observe(movie);
  return draw;
}
