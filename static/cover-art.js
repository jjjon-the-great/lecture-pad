// All cover plates use the same 360 × 150 coordinates and inherit currentColor.
// Only numeric drawing parameters enter the SVG. Titles never become markup.
const coverArt=(()=>{
  const {sin,cos,PI,round,pow}=Math, tau=2*PI;
  const n=x=>round(x*10)/10;
  const pair=(x,y)=>n(x)+' '+n(y);
  const series=(count,fn)=>Array.from({length:count},(_,i)=>fn(i)).join('');
  const path=(d,alpha=1)=>`<path d="${d}" opacity="${alpha.toFixed(3)}"/>`;
  const dot=(x,y,r=3)=>`<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="currentColor" stroke="none"/>`;
  const oval=(x,y,a,b=a,angle=0,alpha=1)=>`<ellipse cx="${n(x)}" cy="${n(y)}" rx="${n(a)}" ry="${n(b)}" transform="rotate(${n(angle)} ${n(x)} ${n(y)})" opacity="${alpha.toFixed(3)}"/>`;
  const trace=(count,xy)=>series(count+1,i=>(i?'L':'M')+xy(i/count));
  const line=(a,b)=>'M'+a+'L'+b;
  const polar=(angle,r,ry=r,x=180,y=75)=>pair(x+cos(angle)*r,y+sin(angle)*ry);
  const radials=(x,y,count,start,end,phase=0)=>series(count,i=>{
    const a=i*tau/count+phase;
    return line(polar(a,start,start,x,y),polar(a,end,end,x,y));
  });
  const books=[], illustrations=new Map();
  function register(fields){
    for(const [id,{title,match,plates}] of Object.entries(fields)){
      const motifs=[];
      for(const [label,render] of Object.entries(plates)){
        const name=(id+'-'+label).toLowerCase().replace(/[^a-z0-9]+/g,'-');
        if(illustrations.has(name))throw new Error('Duplicate cover '+name);
        illustrations.set(name,{label,render});
        motifs.push(name);
      }
      books.push({id,title,match,motifs});
    }
  }
  // Shared, low-contrast line fields for the registered cover books.
  function backdrop(key,a,b,c){
    const {sin,cos,PI}=Math, tau=2*PI, p=a*tau, q=b*tau;
    const wave=/economics|history|archaeology|literature|linguistics|communications|music|theater|anthropology|generalabstract|religions/.test(key);
    const fan=/law|politics|publicpolicy|architecture|ancient|medieval|business|international/.test(key);
    const weave=/crafts|design|visualarts|sociology|logistics|accounting|marketing/.test(key);
    if(wave){
      return series(15,i=>path(trace(90,t=>pair(
        -12+384*t,
        23+i*7.4+(4+4*c)*sin(t*tau*(1.1+a*.5)+p+i*.23)
          +(2+b*2)*sin(t*tau*2.1-q+i*.08)
      )),.28));
    }
    if(fan){
      const cx=180+(a-.5)*78, cy=75+(b-.5)*46;
      return series(18,i=>{
        const y=-16+i*182/17;
        const end=150-y+(c-.5)*38;
        return path(`M${pair(-12,y)}Q${pair(cx,cy+(i-8.5)*(c-.5)*1.8)} ${pair(372,end)}`,.26);
      })+series(9,i=>path(
        `M${pair(-12,-10+i*21)}Q${pair(cx,cy+(a-.5)*30)} ${pair(372,160-i*21)}`,.22
      ));
    }
    if(weave){
      return series(12,i=>path(trace(80,t=>pair(
        -12+384*t,24+i*9+(5+a*4)*sin(t*tau*(1.3+c*.4)+p+i*.4)
      )),.25))+series(11,i=>{
        const x=-12+i*38.4;
        return path(`M${pair(x,-14)}Q${pair(x+(b-.5)*60,75+(c-.5)*25)} ${pair(x+(a-.5)*22,164)}`,.19);
      });
    }
    return series(14,i=>path(trace(150,t=>pair(
      180+(115+i*1.5)*cos(t*tau+p+i*.1),
      75+(36+i*1.5)*sin(t*tau*(2+a*.25)+q+i*.18)
    )),.24));
  }
  function draw(name,seed=0){
    const a=(seed&255)/255, b=(seed>>>8&255)/255, c=(seed>>>16&255)/255;
    const illustration=illustrations.get(name);
    if(illustration)return illustration.render({a,b,c,seed,n,pair,series,path,dot,oval,trace,polar,backdrop:key=>backdrop(key,a,b,c)});
    const phase=a*tau, center=140+80*b;
    const wave=(f,t=60)=>trace(t,x=>pair(360*x,75+f(x)));
    const band=(count,fn)=>series(count,i=>path(wave(x=>fn(x,i/(count-1))),.38+.6*i/count));
    const ring=(x,y,r)=>oval(x,y,r)+dot(x,y,r*.35);
    const fine=(count,fn)=>path(series(count,fn),.64);
    switch(name){
      // The original three sample illustrations.
      case 'fourier':
        return series(18,j=>path(trace(180,t=>{
          const x=360*t;
          return pair(x,76+30*sin(x/38+j*.14)+14*sin(x/18-j*.064)+.9*(j-9));
        }),.35+j*.035));
      case 'graph':{
        const angle=i=>i*tau/13-.15, at=i=>polar(angle(i),102,56);
        return fine(13,i=>[1,3,5].map(d=>line(at(i),at(i+d))).join(''))+
          series(13,i=>dot(180+102*cos(angle(i)),75+56*sin(angle(i)),3.6));
      }
      case 'orbit':
        return series(11,i=>oval(180,75,127-4*i,38-2*i,4*i-21,.72))+
          dot(180,75,11)+dot(271,21,4.5)+dot(74,101,3.5);

      // Life sciences. Silhouettes are diagrammatic, never source material.
      case 'helix':{
        const strand=(x,i=0)=>42*sin(tau*(1.5+b*.6)*x+phase+i*.07);
        return fine(46,i=>{
          const x=i/45, y=strand(x);
          return line(pair(360*x,75-y),pair(360*x,75+y));
        })+series(5,i=>path(wave(x=>strand(x,i))+wave(x=>-strand(x,i))))+
          series(15,i=>dot(24*i,75+strand(i/15),2.7));
      }
      case 'membrane':{
        const y=x=>75+22*cos(x/59+phase)+9*sin(x/33+3*b);
        return series(2,j=>series(37,i=>{
          const x=i*10, side=j?1:-1, top=y(x)+side*24, end=y(x)+side*3;
          return oval(x,top,3.9)+path([-2,2].map(k=>`M${pair(x+k,top-side*4)}q4 ${-9*side} 0 ${-12*side}T${pair(x+k,end)}`).join(''),.8);
        }))+series(12,i=>dot((i*103+center)%360,i%2?15+i:135-i,1.8+i%3));
      }
      case 'cells':{
        const cell=(x,y,r,i)=>fine(3,j=>trace(48,t=>{
          const angle=t*tau, radius=r*(1+.08*sin(5*angle+phase+i)+.06*cos(3*angle+i))-j*2.8;
          return polar(angle,radius*1.1,radius,x,y);
        })) + ring(x+r*.12,y-r*.1,r*.32)+series(8,k=>dot(x+r*.57*cos(k+phase),y+r*.55*sin(k+phase),1.5));
        return cell(center,75,53,1)+cell(center-108,48,33,2)+cell(center+105,98,36,3)+
          cell(center+86,28,17,4)+cell(center-76,118,19,5);
      }
      case 'division':
        return series(2,i=>{
          const x=180+(i?1:-1)*(57+9*b), y=75+(i?1:-1)*(a-.5)*28;
          return oval(x,y,58,51)+oval(x,y,54,47)+fine(13,k=>{
            const h=k*5-30;
            return `M${pair(x-43,y)}q39 ${h*2} 86 0`;
          })+dot(x-43,y,4)+dot(x+43,y,4)+series(4,k=>dot(x+6*sin(phase+k),y-22+k*14,3.5));
        });
      case 'organelle':{
        const slant=(a-.5)*30;
        return `<g transform="rotate(${n(slant)} 180 75)">`+oval(180,75,121,52)+oval(180,75,116,47)+
          series(3,j=>path(trace(150,x=>pair(78+204*x,75+((25+10*sin(phase+5*x))*sin(.65+1.84*x))*sin(tau*(6+round(b*4))*x+j*.23)))))+
          series(16,i=>dot(91+i*12,75+(i%2?1:-1)*(21+19*sin(i*PI/16)),1.7))+'</g>';
      }
      case 'protein':
        return series(8,i=>path(trace(120,t=>pair(180+102*cos(tau*t+phase)+25*cos(5*tau*t+i*.1),
          75+32*sin(tau*t*(2+round(b*2)))+19*sin(5*tau*t+i*.18))),.7));
      case 'synapse':
        return series(2,j=>{
          const x=j?274:86,y=57+37*(j?a:b);
          return ring(x,y,12)+fine(18,i=>{
            const v=(i-8.5)*10;
            return `M${pair(x,y)}q${j?-36:36} ${v*.35} ${j?-81:81} ${v}M${pair(x,y)}l${j?92:-92} ${v*1.3}`;
          });
        })+series(16,i=>dot(180+6*sin(phase+3*i),i*10,1.8));
      case 'branch':{
        function fork(x,y,len,angle,level){
          if(!level)return dot(x,y,2.6);
          const dx=len*cos(angle),dy=len*sin(angle), arc=.24+b*.35;
          return path(line(pair(x,y),pair(x+dx,y+dy)))+
            fork(x+dx,y+dy,len*.78,angle+arc,level-1)+fork(x+dx,y+dy,len*.8,angle-arc*.83,level-1);
        }
        return fork(181,75,44,.22-a*.4,5)+fork(179,75,44,PI+.2-c*.4,5)+ring(180,75,10);
      }
      case 'petals':
        return series(16+round(b*8),i=>oval(180+49*cos(i*.4+phase),75+26*sin(i*.4+phase),48,14+6*c,26*sin(i*.4+phase),.8))
          +oval(180,75,14)+path(radials(180,75,18,3,11,phase));
      case 'pulse':
        return series(8,i=>path(wave(x=>{
          const t=(x-.45-.1*a)*12;
          return (48-i*2)*Math.exp(-t*t)*sin(t*6+.2*i)+sin(13*x+phase)*7+i*2-7;
        },140),.4+i*.07))+dot(40,75+sin(1.44+phase)*7,4);

      // Physical sciences and mathematics.
      case 'atom':
        return series(5,i=>oval(180,75,100-i*6,22+6*b,(i-2)*15+a*13-7))+
          ring(180,75,10)+series(7,i=>dot(180+117*cos(phase+i*.90),75+54*sin(phase+i*.90),i%3+2));
      case 'molecule':
        return series(5,i=>{
          const x=46+i*67,y=75+(i%2?1:-1)*19+sin(i+phase)*7;
          return path(trace(6,t=>polar(t*tau+PI/6,31,31,x,y)))+
            series(6,j=>dot(x+31*cos(j*PI/3+PI/6),y+31*sin(j*PI/3+PI/6),j%3===1?5:2.3))+
            (i<4?path(line(pair(x+27,y+(i%2?-15:15)),pair(x+40,75+(i%2?-4:4)+sin(i+1+phase)*7))):'');
        });
      case 'lattice':
        return series(5,j=>series(11,i=>{
          const x=i*32+8+j%2*16,y=19+28*j;
          return dot(x,y,2+1.8*sin(i*.6+j+phase))+
            path('M'+pair(x,y)+(j<4?'l16 28h-32Z':'h32'),.52);
        }));
      case 'field':
        return fine(16,i=>{
          const offset=8+i*9;
          return series(2,j=>`M84 75C${pair(84-offset,75+(j?1:-1)*offset)} ${pair(276+offset,75+(j?1:-1)*offset*(.65+b))} 276 75`);
        })+dot(84,75,7)+dot(276,75,7);
      case 'prism':
        return path('M118 125 176 22 239 125Z')+fine(14,i=>`M0 ${40+i*1.7}L150 ${69+i}L213 ${71+i*.8}L360 ${8+i*(8+b*2)}`);
      case 'eclipse':
        return series(11,i=>oval(center,75,49+i*2.8,49+i*1.1,0,1-.08*i))+
          dot(center+19*a,75,37)+path(radials(center,75,60,83,98,phase),.56);
      case 'constellation':{
        const points=Array.from({length:12},(_,i)=>pair(38+i*26,75+44*sin(i*1.3+phase)+12*cos(i*4*b)));
        return path('M'+points.join('L'))+fine(8,i=>line(points[i],points[i+4]))+
          points.map((p,i)=>dot(...p.split(' ').map(Number),2+i%4)).join('')+
          series(38,i=>dot((i*83+center)%360,10+(i*71+phase*9)%130,1));
      }
      case 'interference':
        return series(2,j=>series(16,i=>oval(180+(j?1:-1)*(53+12*a),75,8+i*6,6+i*3.8,(b-.5)*24,.67)));
      case 'wave':
        return band(15,(x,t)=>34*sin(x*(9+a*7)+t*2+phase)+13*cos(19*x-t+2*b)+12*(t-.5));
      case 'bell':
        return band(13,(x,t)=>42-98*Math.exp(-pow((x-.45-a*.1)/(.09+t*.2),2))+7*t)+
          path('M40 124H320M180 22V129',.47);
      case 'grid':
        return fine(16,i=>`M${pair(-20+i*25,134)}l${n(20+85*a)} -118M0 ${12+9*i}h360`)+
          path('M65 106L184 29L290 88L171 130Z M184 29 171 130 M65 106 290 88')+
          dot(65,106,4)+dot(184,29,4)+dot(290,88,4)+dot(171,130,4);
      case 'rose':
        return fine(6,i=>trace(180,t=>{
          const r=sin((3+round(c*4))*tau*t+i*.09);
          return polar(tau*t+phase,r*116,r*60);
        }));
      case 'chords':{
        const count=41+round(b*18), step=2+round(a*4);
        return oval(180,75,116,60)+fine(count,i=>line(polar(i*tau/count,116,60),polar(step*i*tau/count,116,60)));
      }
      case 'conic':
        return series(19,i=>oval(180,75,125,9+i*2.4,i*(.8+a)-19,.72));
      case 'spiral':
        return fine(6,j=>trace(150,x=>polar(6*PI*x+phase+j*.14,135*x,62*x)))+
          series(10,i=>dot(180+13*i*cos(i*1.85+phase),75+6*i*sin(i*1.85+phase),2.5));


      // Technology, society and the arts.
      case 'network':{
        const cols=[2+round(2*c),5+round(b),4+round(a*2),3+round(2*b),2+round(c)], nodes=cols.map((count,i)=>Array.from({length:count},(_,j)=>[48+i*66,75+(j-(count-1)/2)*(19+4*a)]));
        return nodes.map((col,i)=>col.map(([x,y])=>
          (i?path(nodes[i-1].map(p=>line(pair(...p),pair(x,y))).join(''),.42):'')+dot(x,y,4.3)).join('')).join('');
      }
      case 'circuit':
        return series(16,i=>{
          const x=55+(i*41+center)%179,y=15+i*8,d=(i%2?1:-1)*25;
          return path(`M0 ${y}H${n(x)}l25 ${d}H${n(x+60)}`,.78)+dot(x+60,y+d,3);
        });
      case 'binary':
        return series(9,j=>series(20,i=>{
          const f=sin(phase+i*.61+j*.92)+cos(j*b+i*.26);
          return f>0?dot(47+i*14,19+j*14,2+f*1.6):oval(47+i*14,19+j*14,1.8);
        }));
      case 'spectrum':
        return series(56,i=>{
          const x=i/55,y=(.2+.8*sin(PI*x))*(28+19*sin(29*x+phase)+11*cos(87*x+b));
          return path('M'+pair(17+326*x,75-y)+'v'+n(2*y),.85)+dot(17+326*x,75-y,1.65);
        });
      case 'staves':
        return series(3,j=>{
          const y=x=>32*sin(8*x+phase)+32*(j-1)*cos(x*3+b)-5;
          return fine(5,i=>wave(x=>y(x)+i*3.8))+
            series(6,i=>{
              const x=(i+.4+j*.19)/6;
              return dot(x*360,75+y(x)+3.8*((i+j)%5),3.8);
            });
        });
      case 'pages':
        return series(15,i=>{
          const h=i*3.2,mid=n(center);
          return path(`M47 ${n(25+h)}Q${n(center-48)} ${n(9+h)} ${mid} ${n(76+h)}Q${n(center+49)} ${n(19+h)} 313 ${n(25+h)}`,.76);
        })+path(`M${n(center)} 74v54`);
      case 'arches':
        return series(13,i=>{
          const x=61+i*12, r=40+20*sin(i/8+b);
          return path(`M${n(x)} 134V74a${n(r)} ${n(r)} 0 1 1 ${n(2*r)} 0V134`,.8);
        })+path('M44 135h269')+dot(123+50*b,73,8);
      case 'routes':{
        const y=i=>104+16*cos(i*4+phase);
        return series(9,i=>{
          const x=36+i*34;
          return path(`M${pair(36,y(0))}Q${pair(41+17*i,66-12*i)} ${pair(x,y(i))}`,.9)+dot(x,y(i),3.8);
        })+path('M34 128h285',.55);
      }
      case 'terrain':
        return band(16,(x,t)=>28*t+19-71*Math.exp(-pow((x-.42-b*.21+t*.09)/.17,2))+12*sin(21*x+phase+t*4))+oval(a*96+43,36,13);
      case 'topography':
        return fine(14,i=>trace(86,t=>{
          const angle=t*tau, r=11+i*4+sin(4*angle+phase)*4+cos(3*angle-i*.2)*5;
          return polar(angle,r*(1.65+.5*c),r*.91,center,75);
        }))+dot(center,75,2.7);
      case 'compass':
        return oval(180,75,57)+oval(180,75,62)+path(radials(180,75,48,52,57))+
          path(trace(16,t=>polar(t*tau+phase,round(t*16)%2?15:49))+'Z')+
          fine(8,i=>`M0 ${40+10*i}Q52 ${30+8*i} 114 ${40+10*i}M246 ${40+10*i}Q301 ${58+8*i} 360 ${40+10*i}`)+dot(180,75,5);
      case 'market':
        return series(10,i=>path(`M46 ${15+i*6}Q${n(center)} 113 312 ${88+i*5}M46 ${134-i*4}Q${n(center)} ${125-i*6} 312 ${19+i*4}`,.65))+
          dot(176,84,5);
      case 'steps':
        return series(23,i=>{
          const x=40+12*i,h=15+67*i/23+32*sin(i*.53+phase);
          return path(`M${x} 132V${n(126-h)}h8V132Z`,.72)+dot(x+4,119-h,2.5);
        });
      case 'balance':
        return series(13,i=>oval(145+70*a,75,49+i*5,50-i*2,(i-6)*2,.58))+
          oval(216-40*a,75,51)+dot(216-40*a,75,8);
      case 'script':
        return fine(6,i=>trace(160,t=>pair(20+t*320+19*cos(t*tau*6+phase+i*.13),
          76+21*sin(t*9)+32*sin(t*tau*6+phase-i*.12))));
      case 'rosette':
        return series(3,j=>series(14,i=>oval(83+97*j,75,47,11+8*b,i*180/14+j*13+phase,.71)));
      // General-purpose prints.
      case 'ribbon':
        return band(16,(x,t)=>39*cos(7*x+phase+t*2.6)*sin(5*x+2*b)+37*(t-.5));
      case 'fan':
        return fine(29,i=>`M${pair(30+i*8,133)}Q${pair(center,15+112*a)} ${pair(330-i*7,17)}`);
      case 'fold':
        return series(16,i=>path(`M${22+i*4} ${45+i*4}L${n(center-60+i*5)} 19L${n(center-14+i*5)} 131L${282+i*4} ${38+i*4}`,.85));
      case 'moonrise':
        return oval(center,68,48)+dot(center,68,30)+path(radials(center,68,23,34,43,phase))+
          band(10,(x,t)=>17+4.5*t+6*cos(14*x+t*3+a));
      case 'shell':
        return series(22,i=>oval(97+7*i,82+12*sin(i/4+phase),31+19*sin(i/7),46+6*cos(i/3),-38+i*3,.69));
      case 'loom':
        return band(18,(x,t)=>42*sin(x*5+phase+PI*t)+8*cos(x*15+4*t)+t*10);
      case 'lens':
        return fine(24,i=>`M39 75Q${pair(center,(i-10)*10)} 321 75Q${pair(center,222-i*8)} 39 75`)+
          dot(39,75,4)+dot(321,75,4)+ring(center,75,18);
      case 'knot':
        return fine(8,j=>trace(160,t=>pair(180+90*sin(t*tau*2+phase+j*.045)+25*sin(3*t*tau),75+51*sin(3*t*tau+j*.07))));
      case 'sunflower':
        return series(250,i=>dot(center+6.6*Math.sqrt(i)*cos(i*2.39996+phase),75+3.7*Math.sqrt(i)*sin(i*2.39996+phase),1+i/160));
      case 'tides':
        return band(14,(x,t)=>41*(t-.5)+25*sin(6*x+phase+5*t)+9*cos(22*x-2*t));
      default: throw new Error('Unknown cover motif '+name);
    }
  }
  return {draw,register,books,label:name=>illustrations.get(name)?.label};
})();
const registerCoverBook=coverArt.register;
if(typeof module!=='undefined'&&module.exports){
  module.exports=coverArt;
  globalThis.registerCoverBook=registerCoverBook;
}
