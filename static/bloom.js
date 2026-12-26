// A fragment shader builds a short sequence of displacement maps. SVG samples
// the live page with them, so ink, PDFs and text all tear without a screen grab.
const bloomEffect=(()=>{
  const width=48, height=320, count=14, duration=360;
  const vertex=`#version 300 es
    void main(){
      vec2 p=vec2(gl_VertexID==1?3.0:-1.0,gl_VertexID==2?3.0:-1.0);
      gl_Position=vec4(p,0.,1.);
    }`;
  const fragment=`#version 300 es
    precision highp float;
    out vec4 pixel;
    float noise(vec2 p){
      vec3 v=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
      v+=dot(v,v.yzx+33.33);
      return fract((v.x+v.y)*v.z);
    }
    void main(){
      float frame=floor(gl_FragCoord.x/${width}.0);
      float x=fract(gl_FragCoord.x/${width}.0);
      float y=1.-gl_FragCoord.y/${height}.0;
      // Rows lose horizontal sync in groups, with a narrow rolling wave
      // of finer interference moving through the page.
      float band=floor(y*19.+frame*.37);
      float jitter=noise(vec2(floor(y*109.),frame));
      float kick=noise(vec2(band,floor(frame*.66)))-.5;
      float tear=kick*(.32+step(.26,abs(kick))*.42);
      float wave=exp(-abs(y-frame/${count-1}.0)*14.);
      float grain=noise(vec2(floor(x*11.),floor(y*185.)+frame));
      float dx=tear+(jitter-.5)*(.034+.12*wave)
              +wave*(.035*sin(y*146.+frame)+.085*(grain-.5));
      float dy=(noise(vec2(band,frame))-.5)*.034;
      float fringe=.009+.011*jitter+.025*wave;
      // Two horizontal sample positions and a shared vertical displacement.
      pixel=vec4(.5+dx-fringe,.5+dy,.5+dx+fringe,1.);
    }`;

  function renderAtlas(){
    const canvas=document.createElement('canvas');
    canvas.width=width*count;
    canvas.height=height;
    const gl=canvas.getContext('webgl2',{antialias:false,alpha:false,depth:false});
    if(!gl)return null;
    try{
      const program=gl.createProgram();
      for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
        const shader=gl.createShader(type);
        gl.shaderSource(shader,source);
        gl.compileShader(shader);
        gl.attachShader(program,shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
      gl.useProgram(program);
      gl.drawArrays(gl.TRIANGLES,0,3);
      const atlas=document.createElement('canvas');
      atlas.width=canvas.width;
      atlas.height=height;
      atlas.getContext('2d').drawImage(canvas,0,0);
      return gl.isContextLost()?null:atlas;
    }finally{
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  }

  let maps,splitChannels=false;
  function buildMaps(){
    let atlas;
    try{atlas=renderAtlas()}catch{/* Context creation can be blocked by the browser. */}
    const canvas=document.createElement('canvas');
    canvas.width=atlas?width:1;
    canvas.height=height;
    const ctx=canvas.getContext('2d');
    if(!ctx)return;
    splitChannels=!!atlas;
    return Array.from({length:count},(_,i)=>{
      if(atlas)ctx.drawImage(atlas,-i*width,0);
      else{
        // Keep a simpler scanline distortion on machines without WebGL2.
        for(let y=0;y<height;y++){
          const row=128+Math.round(59*Math.sin(Math.floor(y/16)*31+i*13)+10*Math.sin(y*2.4+i));
          ctx.fillStyle=`rgb(${row},128,128)`;
          ctx.fillRect(0,y,1,1);
        }
      }
      return canvas.toDataURL();
    });
  }

  function prepare(){
    if(maps!==undefined||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    // Some privacy settings disable canvas readback. Never block the unlock.
    try{maps=buildMaps()||null}catch{maps=null}
  }

  function filter(){
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('class','bloom-glitch');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML=`<defs>
      <filter id="petalShift" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
        <feImage preserveAspectRatio="none" result="map"/>
        <feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" result="left"/>
        ${splitChannels?`<feDisplacementMap in="SourceGraphic" in2="map" xChannelSelector="B" yChannelSelector="G" result="right"/>
        <feColorMatrix in="left" values=".82 0 0 0 0  0 .68 0 0 0  0 0 .16 0 0  0 0 0 1 0" result="gold"/>
        <feColorMatrix in="right" values=".18 0 0 0 0  0 .32 0 0 0  0 0 .84 0 0  0 0 0 1 0" result="violet"/>
        <feComposite in="gold" in2="violet" operator="arithmetic" k2="1" k3="1"/>`:''}
      </filter>
    </defs>`;
    return svg;
  }

  async function play(reveal){
    if(matchMedia('(prefers-reduced-motion: reduce)').matches)return reveal();
    prepare();
    if(!maps)return reveal();
    const svg=filter();
    const image=svg.querySelector('feImage');
    const offsets=svg.querySelectorAll('feDisplacementMap');
    let switched=false;
    const commit=()=>{if(!switched){switched=true;reveal()}};
    try{
      document.body.append(svg);
      const distance=Math.min(310,innerWidth*.25);
      let start,previous=-1;
      while(true){
        const now=await new Promise(requestAnimationFrame);
        if(document.hidden)break;
        start??=now;
        let t=(now-start)/duration;
        if(!switched&&t>=.5){
          // Even a slow frame must show the peak with the new palette.
          commit();
          start=now-duration/2;
          t=.5;
        }
        if(t>=1)break;
        const i=Math.floor(t*count);
        if(i===previous)continue;
        previous=i;
        image.setAttribute('href',maps[i]);
        const strength=Math.sin(Math.PI*(i+.5)/count)**1.45;
        for(const offset of offsets)offset.setAttribute('scale',distance*strength);
        if(i===0)document.documentElement.classList.add('blooming');
      }
    }finally{
      document.documentElement.classList.remove('blooming');
      svg.remove();
      commit();
    }
  }
  return {play,prepare};
})();
