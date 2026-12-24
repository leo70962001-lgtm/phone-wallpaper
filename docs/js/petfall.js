// Coordinates and forces scale with the viewport. World time follows the clip,
// including pauses and dropped frames. Only the falling icons join this world.
export function makeFall(panel, buttons, source, burst=false, lead=0) {
  const {Engine, Bodies, Body, Composite} = window.Matter;
  const world=Engine.create({positionIterations:9, velocityIterations:7});
  const bounds=panel.getBoundingClientRect();
  const width=bounds.width, height=bounds.height;
  const originX=source.x-bounds.left, originY=source.y-bounds.top;
  world.gravity.y=height*.0039;
  const staticBody={isStatic:true,friction:.65,restitution:.25};
  Composite.add(world.world,[
    Bodies.rectangle(-26,height/2,64,height*2,staticBody),
    Bodies.rectangle(width+26,height/2,64,height*2,staticBody),
    Bodies.rectangle(width/2,-32,width+128,64,staticBody),
  ]);
  const tiles=buttons.map(button=>{
    const r=button.querySelector('svg').getBoundingClientRect();
    const x=r.left+r.width/2-bounds.left,y=r.top+r.height/2-bounds.top;
    const size=r.width;
    const body=Bodies.rectangle(x,y,size,size,{
      chamfer:{radius:size*.24,quality:4}, friction:.58,frictionAir:.004,
      restitution:.39,slop:.08
    });
    const dist=Math.hypot(x-originX,y-originY);
    const delay=burst ? Math.max(0,dist-size*.85)/height*.17 : dist/height*.26;
    // After the slide, let the top row clear the dock first as the dog walks back.
    // lead: the glass impact comes this much later than the knock, so the dog walks back later too.
    const returnAt=burst ? 4.045+lead+.36*y/height : 1.64+delay;
    return {button,body,x,y,size,delay,returnAt,started:false,returning:false};
  });
  const step=1/120;
  let time=0;
  function advance() {
    time+=step;
    for (const tile of tiles) {
      const {body,x,y,size,delay}=tile;
      if (time<delay) continue;
      if (!tile.started) {
        tile.started=true;
        Composite.add(world.world,body);
        const outward=(x-originX)/width;
        if (burst) {
          const dx=x-originX,dy=y-originY,d=Math.hypot(dx,dy);
          const angle=d>1 ? Math.atan2(dy,dx) : -Math.PI*.38;
          const kick=size*(.20+.34*Math.exp(-d/(width*.64)));
          Body.setVelocity(body,{x:kick*Math.cos(angle),y:kick*Math.sin(angle)-size*.035});
          body.restitution=.64;
        } else {
          Body.setVelocity(body,{x:size*(outward*.066+(Math.random()-.5)*.035), y:-size*(.035+.035*Math.random())});
        }
        Body.setAngularVelocity(body,(Math.random()-.5)*(burst ? .32 : .14));
      }
      // The pressed muzzle holds open a gap while the outer tiles rebound.
      if (burst && time<.52 && !tile.exited) {
        const dx=body.position.x-originX,dy=body.position.y-originY;
        const d=Math.hypot(dx,dy);
        const radius=width*.44*Math.min(1,time/.105,(.52-time)/.19);
        if (d>0 && d<radius) {
          const v=(body.velocity.x*dx+body.velocity.y*dy)/d;
          const kick=Math.max(0,(radius-d)*.16-v);
          Body.setVelocity(body,{x:body.velocity.x+dx/d*kick,y:body.velocity.y+dy/d*kick});
        }
      }
      // Open bottom: let each tile clear the entire phone, including the dock.
      // Park it just outside so the spring has a bounded distance to travel.
      if (!tile.exited && body.position.y>height+size) {
        tile.exited=true;
        body.collisionFilter.mask=0;
        Body.setStatic(body,true);
      }
      if (!tile.exited || time<tile.returnAt) continue;
      if (!tile.returning) {
        tile.returning=true;
        Body.setStatic(body,false);
        tile.targetAngle=Math.round(body.angle/(2*Math.PI))*2*Math.PI;
      }
      // Damped spring back to the original slot, cancelling gravity on the way.
      const force=(delta,velocity)=>(delta*270-velocity*60*25)*body.mass/1e6;
      Body.applyForce(body,body.position,{
        x:force(x-body.position.x,body.velocity.x),
        y:force(y-body.position.y,body.velocity.y)-world.gravity.y*world.gravity.scale*body.mass
      });
      body.torque=body.inertia*((tile.targetAngle-body.angle)*270-25*body.angularVelocity*60)/1e6;
    }
    Engine.update(world,step*1000);
  }
  return {
    draw(elapsed) {
      if (elapsed-time<step) return;
      while (time+step<=elapsed) advance();
      for (const {body,button,x,y,size,delay,returnAt,started} of tiles) {
        if (!started) continue;
        const dx=body.position.x-x,dy=body.position.y-y;
        button.style.transformOrigin='50% '+size/2+'px';
        button.style.transform=`translate(${dx}px,${dy}px) rotate(${body.angle}rad)`;
        button.style.color=`rgba(255,255,255,${Math.min(1,Math.max(0,1-(elapsed-delay)*6,(elapsed-returnAt-.30)*5))})`;
        button.style.textShadow='none';
      }
    },
    dispose() {
      for(const {button} of tiles){
        for (const p of ['transform','transform-origin','color','text-shadow']) button.style.removeProperty(p);
      }
      Composite.clear(world.world,false);
      Engine.clear(world);
    }
  };
}
