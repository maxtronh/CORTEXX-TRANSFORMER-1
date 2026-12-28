(()=>{
'use strict';

function el(tag,attrs={},text){
  const n=document.createElement(tag);
  for(const [k,v] of Object.entries(attrs)){
    if(v!==undefined&&v!==null)n.setAttribute(k,String(v));
  }
  if(text!==undefined)n.textContent=text;
  return n;
}

function createProjector(cam,w,h){
  const rad=Math.PI/180,a=cam.yaw*rad,b=cam.pitch*rad;
  const scale=Math.min(w/1900,h/(cam.perspective?1790:1380))*cam.zoom;
  return ([x,y,z])=>{
    const u=x*Math.cos(a)+y*Math.sin(a),v=y*Math.cos(a)-x*Math.sin(a);
    const depth=v*Math.cos(b)-(z-70)*Math.sin(b);
    const W=cam.perspective?1+depth/2400:1;
    return [w/2+u*scale/W,h/2-((z-70)*Math.cos(b)+v*Math.sin(b))*scale/W,depth/1800/W,W];
  };
}

function buildElevationMesh(heights,n){
  const scaleM=6016/1200, step=1200/n, faces=[];
  const wall=[.27,.32,.36], base=-50;
  const sample=(x,y)=>(heights[Math.max(0,Math.min(64,Math.round(32+y/18.75)))][Math.max(0,Math.min(64,Math.round(32+x/18.75)))]-640)/scaleM;
  const ramp=[[.08,.32,.39],[.18,.56,.47],[.76,.78,.48],[1,.93,.79]];
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const x=i*step-600,y=j*step-600;
    const p=(px,py)=>[px,py,sample(px,py)];
    const a=p(x,y),b=p(x+step,y),c=p(x+step,y+step),d=p(x,y+step);
    for(const t of [[a,b,c],[a,c,d]]){
      const z=t.reduce((s,v)=>s+v[2],0)/3;
      const [u,v,w]=t;
      const dx=(v[2]-u[2])/step, dy=(w[2]-v[2])/step;
      const light=.73+.32*(1+(t[1]===b?dx-dy:-dx-2*dy)*.75)/Math.hypot(1,dx,dy);
      const k=Math.min(2.99,Math.max(0,z/44)), l=Math.floor(k);
      faces.push({t,top:true,color:ramp[l].map((c0,idx)=>light*(c0+(k-l)*(ramp[l+1][idx]-c0)))});
    }
    const down=v=>[v[0],v[1],base];
    for(const [u,v] of [[a,b],[b,c],[c,d],[d,a]]){
      if([0,1].some(k=>Math.abs(u[k])===600&&u[k]===v[k])){
        const color=u[0]===v[0]?wall:[.18,.23,.27];
        faces.push({t:[u,v,down(v)],color},{t:[u,down(v),down(u)],color});
      }
    }
  }
  const q=[[-600,-600,base],[600,-600,base],[600,600,base],[-600,600,base]];
  for(const i of [1,2])faces.push({t:[q[0],q[i],q[i+1]],color:[.12,.16,.2]});
  return {faces,step,scaleM};
}

function hitTest(faces,project,x,y){
  let best=Infinity,result=null;
  for(const {t,top} of faces){
    const [a,b,c]=t.map(project);
    const area=(p,q)=>(p[0]-x)*(q[1]-y)-(p[1]-y)*(q[0]-x);
    const A=[area(b,c),area(c,a),area(a,b)], s=A[0]+A[1]+A[2];
    if(!s||A.some(v=>v/s<-1e-8))continue;
    const P=[a,b,c], depth=A.reduce((r,v,i)=>r+v*P[i][2]/s,0);
    if(depth>=best)continue;
    best=depth;
    const weights=A.map((v,i)=>v/P[i][3]), sum=weights.reduce((u,v)=>u+v,0);
    result=top?[0,1,2].map(k=>weights.reduce((r,v,i)=>r+v*t[i][k]/sum,0)):null;
  }
  return result;
}

function initWebGL(canvas){
  const gl=canvas.getContext('webgl2',{antialias:true});
  if(!gl)return null;
  const program=gl.createProgram(), buffer=gl.createBuffer();
  const vs=`#version 300 es
  layout(location=0) in vec4 pos;
  layout(location=1) in vec3 color;
  layout(location=2) in vec2 uv;
  out vec3 tint;
  out vec2 texCoord;
  void main(){gl_Position=pos;gl_PointSize=12.0;tint=color;texCoord=uv;}`;
  const fs=`#version 300 es
  precision highp float;
  in vec3 tint;
  in vec2 texCoord;
  out vec4 pixel;
  uniform bool points;
  uniform bool textured;
  uniform sampler2D tex;
  void main(){
    if(textured){
      pixel=texture(tex,texCoord);
      return;
    }
    pixel=vec4(tint,1.0);
    if(points){
      float d=length(gl_PointCoord-0.5);
      if(d>0.5)discard;
      if(d>0.32)pixel=vec4(1.0);
    }
  }`;
  for(const [type,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){
    const sh=gl.createShader(type);
    gl.shaderSource(sh,src);gl.compileShader(sh);
    if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS)){gl.deleteShader(sh);return null;}
    gl.attachShader(program,sh);gl.deleteShader(sh);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,36,0);
  gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,3,gl.FLOAT,false,36,16);
  gl.enableVertexAttribArray(2);gl.vertexAttribPointer(2,2,gl.FLOAT,false,36,28);
  gl.enable(gl.DEPTH_TEST);
  gl.clearColor(.06,.12,.19,1);
  let texObj=null;
  return {
    gl,
    setTexture(img){
      if(!img)return;
      if(!texObj)texObj=gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D,texObj);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    },
    draw(data,triCount,ptCount,texVerts,w,h){
      gl.viewport(0,0,w,h);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,data,gl.DYNAMIC_DRAW);
      const uPts=gl.getUniformLocation(program,'points');
      const uTex=gl.getUniformLocation(program,'textured');
      let offset=0;
      if(texVerts>0&&texObj){
        gl.bindTexture(gl.TEXTURE_2D,texObj);
        gl.uniform1i(uTex,1);gl.uniform1i(uPts,0);
        gl.drawArrays(gl.TRIANGLES,0,texVerts);
        offset=texVerts;
      }
      gl.uniform1i(uTex,0);
      if(triCount>0){gl.uniform1i(uPts,0);gl.drawArrays(gl.TRIANGLES,offset,triCount);offset+=triCount;}
      if(ptCount>0){gl.uniform1i(uPts,1);gl.drawArrays(gl.POINTS,offset,ptCount);}
    },
    dispose(){
      if(texObj)gl.deleteTexture(texObj);
      gl.deleteBuffer(buffer);gl.deleteProgram(program);
    }
  };
}

function mount(container,options){
  const isElevation=options.mode==='elevation'&&options.terrain&&Array.isArray(options.terrain.heights);
  const defaults=isElevation?{yaw:45,pitch:35.26438968,zoom:1,perspective:false,lod:0}:{yaw:18,pitch:42,zoom:1.05,perspective:true,lod:0};
  const cam={...defaults};
  let currentMarkers=(options.markers||[]).slice();
  if(options.point&&!currentMarkers.length){
    currentMarkers=[[options.point[0],options.point[1],options.label||'Selected point']];
  }
  const bounds=options.bounds||[73.65,18.21,73.71,18.28];
  const [west,south,east,north]=bounds;
  const midLon=(west+east)/2, midLat=(south+north)/2;
  const spanLon=Math.max(0.01,east-west), spanLat=Math.max(0.01,north-south);
  const toPlane=([lon,lat])=>[((lon-midLon)/spanLon)*900,((lat-midLat)/spanLat)*720,0];

  container.replaceChildren();
  container.className='geo3d-box';
  const head=el('div',{class:'geo3d-head'});
  const badge=el('span',{class:'badge '+(isElevation?'badge-observed':'badge-local')},
    isElevation?'TRUE ELEVATION · Copernicus WorldDEM-90':'FLAT WGS84 DATUM · No elevation validated');
  const title=el('span',{class:'geo3d-title'},options.label||(isElevation?'Western Ghats 6.016 km':'WGS84 regional plane'));
  head.append(badge,title);

  const controls=el('div',{class:'geo3d-controls',role:'toolbar','aria-label':'3D map controls'});
  const btnIso=el('button',{type:'button'},'Isometric');
  const btnPers=el('button',{type:'button'},'Perspective');
  const btnLeft=el('button',{type:'button','aria-label':'Rotate left'},'↶');
  const btnRight=el('button',{type:'button','aria-label':'Rotate right'},'↷');
  const btnUp=el('button',{type:'button','aria-label':'Tilt steeper'},'Tilt +');
  const btnDown=el('button',{type:'button','aria-label':'Tilt flatter'},'Tilt −');
  const btnOut=el('button',{type:'button','aria-label':'Zoom out'},'−');
  const btnIn=el('button',{type:'button','aria-label':'Zoom in'},'+');
  const btnReset=el('button',{type:'button'},'Reset');
  controls.append(btnIso,btnPers,btnLeft,btnRight,btnDown,btnUp,btnOut,btnIn);
  let lodSel=null;
  if(isElevation){
    lodSel=el('select',{'aria-label':'Terrain grid resolution'});
    [['0','Auto'],['32','188 m'],['64','94 m']].forEach(([v,lbl])=>lodSel.append(el('option',{value:v},lbl)));
    controls.append(lodSel);
  }
  controls.append(btnReset);

  const stage=el('div',{class:'geo3d-stage'});
  const canvas=el('canvas',{class:'geo3d-canvas',tabindex:'0','aria-label':isElevation?'3D elevation terrain viewer':'3D flat WGS84 geographic locator'});
  const fallbackTableWrap=el('div',{class:'table-wrap',hidden:true});
  stage.append(canvas,fallbackTableWrap);

  const footer=el('p',{class:'geo3d-status',role:'status'});
  container.append(head,controls,stage,footer);

  let gpu=null, model=null, meshN=0, textureImg=options.textureImg||null, active=true;
  if(options.preferWebGL!==false){
    gpu=initWebGL(canvas);
    if(gpu&&textureImg)gpu.setTexture(textureImg);
  }

  function updateButtons(){
    btnIso.setAttribute('aria-pressed',String(!cam.perspective));
    btnPers.setAttribute('aria-pressed',String(cam.perspective));
    if(lodSel)lodSel.value=String(cam.lod);
  }

  function render2DFallback(w,h){
    const ctx=canvas.getContext('2d');
    if(!ctx){
      canvas.hidden=true;
      fallbackTableWrap.replaceChildren();
      const note=el('p',null,'Interactive canvas renderer unavailable in this browser context. Tabular source values remain available below.');
      fallbackTableWrap.append(note);
      fallbackTableWrap.hidden=false;
      footer.textContent=isElevation?'Copernicus WorldDEM-90 (646–1,294 m EGM2008) · renderer unavailable':'Flat WGS84 bounds ('+west.toFixed(2)+'°..'+east.toFixed(2)+'° E, '+south.toFixed(2)+'°..'+north.toFixed(2)+'° N) · renderer unavailable';
      return;
    }
    canvas.hidden=false;
    fallbackTableWrap.hidden=true;
    canvas.width=w;canvas.height=h;
    ctx.fillStyle='#0d1a28';ctx.fillRect(0,0,w,h);
    const project=createProjector(cam,w,h);
    if(isElevation){
      if(!model||meshN!==32){model=buildElevationMesh(options.terrain.heights,32);meshN=32;}
      for(const {t,color} of model.faces){
        const pts=t.map(project);
        ctx.beginPath();ctx.moveTo(pts[0][0],pts[0][1]);ctx.lineTo(pts[1][0],pts[1][1]);ctx.lineTo(pts[2][0],pts[2][1]);ctx.closePath();
        ctx.fillStyle=`rgb(${color.map(c=>Math.min(255,Math.max(0,Math.round(c*255)))).join(',')})`;
        ctx.fill();
      }
      footer.textContent=(cam.perspective?'Perspective':'Orthographic')+' · 2D projected DEM fallback (WebGL2 inactive) · 646–1,294 m EGM2008';
      return;
    }
    const corners=[[west,south],[east,south],[east,north],[west,north]].map(c=>project(toPlane(c)));
    ctx.beginPath();corners.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();
    ctx.fillStyle='#132b3f';ctx.fill();ctx.strokeStyle='#65ddc4';ctx.lineWidth=2;ctx.stroke();
    ctx.strokeStyle='#274b66';ctx.lineWidth=1;
    for(let i=1;i<4;i++){
      const lon=west+spanLon*i/4, lat=south+spanLat*i/4;
      const a=project(toPlane([lon,south])), b=project(toPlane([lon,north]));
      ctx.beginPath();ctx.moveTo(a[0],a[1]);ctx.lineTo(b[0],b[1]);ctx.stroke();
      const c=project(toPlane([west,lat])), d=project(toPlane([east,lat]));
      ctx.beginPath();ctx.moveTo(c[0],c[1]);ctx.lineTo(d[0],d[1]);ctx.stroke();
    }
    for(const [lon,lat,lbl] of currentMarkers){
      const p=project(toPlane([lon,lat]));
      ctx.beginPath();ctx.arc(p[0],p[1],5,0,Math.PI*2);
      ctx.fillStyle='#ffd57c';ctx.fill();ctx.strokeStyle='#0d1a28';ctx.stroke();
      if(lbl){ctx.fillStyle='#ecf6ff';ctx.font='11px system-ui';ctx.fillText(lbl,p[0]+8,p[1]+4);}
    }
    footer.textContent=`${cam.perspective?'Perspective':'Orthographic'} · Flat WGS84 (${west.toFixed(2)}°..${east.toFixed(2)}° E, ${south.toFixed(2)}°..${north.toFixed(2)}° N) · No elevation · ${cam.zoom.toFixed(1)}×`;
  }

  function render(){
    if(!active)return;
    updateButtons();
    const w=canvas.clientWidth||520, h=canvas.clientHeight||260;
    if(!gpu){
      render2DFallback(w,h);
      return;
    }
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    const project=createProjector(cam,w,h);
    if(isElevation){
      const n=cam.lod||(w*cam.zoom<560?32:64);
      if(n!==meshN||!model){model=buildElevationMesh(options.terrain.heights,n);meshN=n;}
      const triCount=model.faces.length*3;
      const data=new Float32Array(triCount*9);
      let idx=0;
      for(const {t,color} of model.faces){
        for(const p of t){
          const [sx,sy,sz,W]=project(p);
          data.set([(2*sx/w-1)*W,(1-2*sy/h)*W,sz*W,W,...color,0,0],idx);idx+=9;
        }
      }
      gpu.draw(data,triCount,0,0,w,h);
      const tMeta=options.terrain;
      footer.textContent=`${cam.perspective?'Perspective':'Orthographic'} · True DEM (${Math.round(model.step*model.scaleM)} m grid, ${tMeta.elevation_range_m[0]}–${tMeta.elevation_range_m[1]} m ${tMeta.datum}) · ${cam.zoom.toFixed(1)}× · Click surface to read height`;
      return;
    }
    // Flat WGS84 locator datum (z = 0)
    const tris=[], pts=[];
    const pushTri=(a,b,c,col,uvs=[[0,0],[0,0],[0,0]])=>{
      [a,b,c].forEach((p,i)=>tris.push([p,col,uvs[i]]));
    };
    const c00=toPlane([west,south]), c10=toPlane([east,south]), c11=toPlane([east,north]), c01=toPlane([west,north]);
    const texVerts=textureImg?6:0;
    if(textureImg){
      pushTri(c00,c10,c11,[1,1,1],[[0,1],[1,1],[1,0]]);
      pushTri(c00,c11,c01,[1,1,1],[[0,1],[1,0],[0,0]]);
    }else{
      pushTri(c00,c10,c11,[.09,.20,.30]);
      pushTri(c00,c11,c01,[.09,.20,.30]);
    }
    // Thin graticule lines as narrow datum strips
    const mkLine=(p1,p2,col,thick=3)=>{
      const dx=p2[0]-p1[0], dy=p2[1]-p1[1], len=Math.hypot(dx,dy)||1;
      const nx=-dy/len*thick, ny=dx/len*thick;
      const a=[p1[0]-nx,p1[1]-ny,.4], b=[p1[0]+nx,p1[1]+ny,.4], c=[p2[0]+nx,p2[1]+ny,.4], d=[p2[0]-nx,p2[1]-ny,.4];
      pushTri(a,b,c,col);pushTri(a,c,d,col);
    };
    for(let i=0;i<=4;i++){
      const lon=west+spanLon*i/4, lat=south+spanLat*i/4;
      const col=i===0||i===4?[.39,.86,.77]:[.18,.34,.47];
      mkLine(toPlane([lon,south]),toPlane([lon,north]),col,i===0||i===4?3:1.5);
      mkLine(toPlane([west,lat]),toPlane([east,lat]),col,i===0||i===4?3:1.5);
    }
    for(const [lon,lat] of currentMarkers){
      const p=toPlane([lon,lat]);p[2]=2;
      pts.push([p,[1,.78,.32]]);
    }
    const triCount=tris.length-texVerts;
    const data=new Float32Array((tris.length+pts.length)*9);
    let idx=0;
    for(const [p,col,uv] of tris){
      const [sx,sy,sz,W]=project(p);
      data.set([(2*sx/w-1)*W,(1-2*sy/h)*W,sz*W,W,...col,...uv],idx);idx+=9;
    }
    for(const [p,col] of pts){
      const [sx,sy,sz,W]=project(p);
      data.set([(2*sx/w-1)*W,(1-2*sy/h)*W,(sz-.002)*W,W,...col,0,0],idx);idx+=9;
    }
    gpu.draw(data,triCount,pts.length,texVerts,w,h);
    footer.textContent=`${cam.perspective?'Perspective':'Orthographic'} · Flat WGS84 (${west.toFixed(2)}°..${east.toFixed(2)}° E, ${south.toFixed(2)}°..${north.toFixed(2)}° N) · No elevation · ${cam.zoom.toFixed(1)}×`;
  }

  function setCam(patch){
    Object.assign(cam,patch);
    cam.pitch=Math.min(80,Math.max(10,cam.pitch));
    cam.zoom=Math.min(3,Math.max(.55,cam.zoom));
    render();
  }

  btnIso.onclick=()=>setCam({perspective:false,pitch:35.26438968,yaw:isElevation?45:0});
  btnPers.onclick=()=>setCam({perspective:true});
  btnLeft.onclick=()=>setCam({yaw:cam.yaw-15});
  btnRight.onclick=()=>setCam({yaw:cam.yaw+15});
  btnDown.onclick=()=>setCam({pitch:cam.pitch-6});
  btnUp.onclick=()=>setCam({pitch:cam.pitch+6});
  btnOut.onclick=()=>setCam({zoom:cam.zoom-.2});
  btnIn.onclick=()=>setCam({zoom:cam.zoom+.2});
  btnReset.onclick=()=>setCam({...defaults});
  if(lodSel)lodSel.onchange=e=>setCam({lod:Number(e.target.value)});

  let dragging=false, lastX=0, lastY=0, movedPx=0;
  canvas.addEventListener('pointerdown',e=>{dragging=true;movedPx=0;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture?.(e.pointerId);});
  canvas.addEventListener('pointermove',e=>{
    if(!dragging)return;
    const dx=e.clientX-lastX, dy=e.clientY-lastY;
    movedPx+=Math.hypot(dx,dy);
    lastX=e.clientX;lastY=e.clientY;
    setCam({yaw:cam.yaw+dx*0.45,pitch:cam.pitch+dy*0.35});
  });
  canvas.addEventListener('pointerup',()=>{dragging=false;});
  canvas.addEventListener('keydown',e=>{
    const map={ArrowLeft:{yaw:cam.yaw-15},ArrowRight:{yaw:cam.yaw+15},ArrowUp:{pitch:cam.pitch+5},ArrowDown:{pitch:cam.pitch-5},'+':{zoom:cam.zoom+.2},'=':{zoom:cam.zoom+.2},'-':{zoom:cam.zoom-.2},Home:{...defaults}};
    if(map[e.key]){e.preventDefault();setCam(map[e.key]);}
  });
  if(isElevation){
    canvas.addEventListener('click',e=>{
      if(movedPx>4||!model)return;
      const w=canvas.width||canvas.clientWidth||520, h=canvas.height||canvas.clientHeight||260;
      const hit=hitTest(model.faces,createProjector(cam,w,h),e.offsetX,e.offsetY);
      if(hit){
        const elev=(640+model.scaleM*hit[2]).toFixed(1);
        footer.textContent=`Surface sample · EGM2008 ${elev} m · local (${Math.round(hit[0]*model.scaleM)} m, ${Math.round(hit[1]*model.scaleM)} m)`;
      }
    });
  }
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();gpu?.dispose();gpu=null;render();});
  const ro=new ResizeObserver(()=>render());
  ro.observe(canvas);
  render();

  return {
    setTexture(img){textureImg=img;if(gpu)gpu.setTexture(img);render();},
    setMarkers(m){currentMarkers=m.slice();render();},
    dispose(){active=false;ro.disconnect();gpu?.dispose();gpu=null;}
  };
}

window.CortexGeo3D={mount};
})();
