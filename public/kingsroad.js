// The King's Road and Timber Village: James's script, adapted to Hollowwood's shared world.
// Road, plots, bridge height and solid walls come from shared.js so the server and every player agree.
import * as THREE from 'three';
import { height, groundAt, roadZ, roadProfile, BRIDGE, LOTS as lots, CASTLE_X, CROFT_X } from './shared.js';
const tau=Math.PI*2,abs=Math.abs,sin=Math.sin,cos=Math.cos;
const sat=x=>Math.max(0,Math.min(1,x)),blend=(a,b,t)=>a+(b-a)*t;
const smooth=x=>{x=sat(x);return x*x*(3-2*x)};
const lanes=[0],road=(x,q)=>q+roadZ(x);
const w={T:THREE,kr:null,scene:null,getGroundHeight:groundAt,
  hash(i,j,k){const h=sin(i*127.1+j*311.7+k*74.7+17.3)*43758.5453;return h-Math.floor(h)},
  createInstances(geo,mat,list){
    const m=new THREE.InstancedMesh(geo,mat,list.length),o=new THREE.Object3D(),c=new THREE.Color();
    list.forEach((e,i)=>{o.position.set(e.x,e.y,e.z);o.rotation.set(e.rx||0,e.ry||0,e.rz||0);
      o.scale.set(e.sx??1,e.sy??1,e.sz??1);o.updateMatrix();m.setMatrixAt(i,o.matrix);m.setColorAt(i,c.set(e.color??0xffffff))});
    m.receiveShadow=true;return m;
  }};
 // Paint transparent branch cutouts locally. No external texture requests.
 function texture(w,type){
   const T=w.T,c=document.createElement('canvas');
   c.width=512;c.height=256;
   const g=c.getContext('2d');let n=0;
   const random=()=>w.hash(++n,35,type.length+8372);
   function line(x,y,a,b,width,color){
     g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.stroke();
   }
   if(type==='bark'||type==='stone'||type==='timber'){
     const wood=type!=='stone';
     g.fillStyle=wood?'#c9b89e':'#c1bfab';g.fillRect(0,0,512,256);
     for(let i=0;i<9000;i++){
       const x=random()*512,y=random()*256;
       line(x,y,x+(random()-.5)*(wood?3:13),y+random()*(wood?36:8),
         random()*3+.4,random()>.5?'#35251835':'#fff2ce37');
     }
   }else{
     const leaf=type==='birch';
     line(0,128,504,128,5,'#594431');
     for(let i=0;i<100;i++){
       const t=i/100,x=490*t,s=i%2?1:-1;
       const reach=(.5+random()*.5)*(1-t*.65);
       const endX=x+22+reach*69,endY=128+s*reach*115;
       line(x,128,endX,endY,2,'#504837');
       for(let j=0;j<35;j++){
         const f=j/35,px=blend(x,endX,f),py=blend(128,endY,f);
         const green=leaf?['#a9b550','#749743','#97b54e']:type==='pine'?
           ['#4e754d','#638657','#33593f']:['#34533d','#497352','#234932'];
         const color=green[Math.floor(random()*3)];
         if(leaf){
           g.fillStyle=color;g.beginPath();g.ellipse(px,py,7,4,random()*3,0,tau);g.fill();
         }else line(px,py,px+8+random()*10,py+(j%2?1:-1)*(5+random()*9),2.7,color);
       }
     }
   }
   const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
   map.anisotropy=4;return map;
 }
 function init(w){
   if(w.kr)return w.kr;
   const T=w.T,meshes={},mats={},objects=[];
   const state=w.kr={meshes,mats,objects,boxes:[],carts:[],clock:{value:0}};
   for(const name of ['bark','stone','timber','spruce','pine','birch']){
     const cut=['spruce','pine','birch'].includes(name);
     mats[name]=new T.MeshStandardMaterial({map:texture(w,name),roughness:.97,
       alphaTest:cut?.4:0,side:cut?T.DoubleSide:T.FrontSide});
   }
   // brighten for Hollowwood's darker, graded lighting
   mats.timber.color.setRGB(1.9,1.75,1.6);mats.stone.color.setRGB(1.25,1.22,1.15);
   for(const k of ['spruce','pine'])mats[k].color.setRGB(1.5,1.35,1);
   // Wind moves branch ends more than their attachment points.
   for(const name of ['spruce','pine','birch']){
     mats[name].onBeforeCompile=shader=>{
       shader.uniforms.kingsTime=state.clock;
       shader.vertexShader='uniform float kingsTime;\n'+shader.vertexShader.replace(
         '#include <begin_vertex>',
         `#include <begin_vertex>
          #ifdef USE_INSTANCING
            float phase=instanceMatrix[3].x*.084+instanceMatrix[3].z*.121;
            transformed.y+=dot(position.xz,position.xz)*(.012*sin(kingsTime*1.8+phase)+.005*sin(kingsTime*3.5+phase*2.+position.y));
          #endif`);
       shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
         '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
     };
   }
   meshes.wood=new T.BoxGeometry(1,1,1);
   meshes.pole=new T.CylinderGeometry(.26,.54,1,9);
   meshes.ring=new T.TorusGeometry(.54,.052,5,20);
   meshes.stone=new T.DodecahedronGeometry(.63,0);
   // A curved branch ribbon droops towards its tip. Four rows give it depth.
   for(const name of ['spruce','pine','birch']){
     const pos=[],uv=[],idx=[];
     for(let i=0;i<=5;i++){
       const t=i/5, y=name==='spruce'?-.32*t*t+.055*sin(t*5):.26*t*t;
       for(let j=0;j<3;j++){
         pos.push(t,y-(j===1?0:.12)*(1-t*.7),(j-1)*.35);
         uv.push(t,j*.5);
       }
       if(i<5)for(let j=0;j<2;j++){const k=i*3+j;idx.push(k,k+1,k+3,k+1,k+4,k+3)}
     }
     const geo=meshes[name]=new T.BufferGeometry();
     geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
     geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
     geo.setIndex(idx);geo.computeVertexNormals();
   }
   return state;
 }
 function instances(w,group,geo,mat,list){
   if(!list.length)return;
   const m=w.createInstances(geo,mat,list);
   m.castShadow=true;group.add(m);return m;
 }
 function village(w,s,q,group,block){
   const T=w.T,batches={};
   function mat(id,m){if(!s.mats[id])s.mats[id]=m();return s.mats[id]}
   function painted(id,base,kind){
     return mat(id,()=>{
       const c=document.createElement('canvas');c.width=512;c.height=512;
       const g=c.getContext('2d');let n=0;
       const rand=()=>w.hash(622,++n,1108);
       g.fillStyle=base;g.fillRect(0,0,512,512);
       if(kind==='roof'){
         for(let row=0;row<6;row++){
           for(let i=-1;i<8;i++){
             const x=(i+(row%2)*.5)*64,y=row*512/6;
             g.fillStyle='#211a17';g.fillRect(x,y,64,87);
             g.fillStyle=base;g.fillRect(x+1,y+3,62,79);
             g.fillStyle=rand()>.5?'#efb37922':'#100b0c38';g.fillRect(x+1,y+3,62,80);
             g.fillStyle='#ffdcaa66';g.fillRect(x+2,y+79,60,2);
             for(let l=0;l<20;l++){g.fillStyle='#321a1422';g.fillRect(x+rand()*62,y+4+rand()*44,1,30)}
           }
         }
       }else if(kind==='glass'){
         g.strokeStyle='#271b13';g.lineWidth=14;
         for(let i=-5;i<=5;i++)for(const side of [-1,1]){
           g.beginPath();g.moveTo(i*200,0);g.lineTo(i*200+side*400,512);g.stroke();
         }
         g.strokeStyle='#493220';g.lineWidth=30;g.strokeRect(0,0,512,512);
       }
       for(let i=0;i<13000;i++){
         g.fillStyle=rand()>.5?'#25170d12':'#fff6cc16';
         g.fillRect(rand()*512,rand()*512,rand()*7,rand()*6);
       }
       const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4;
       const hot=id==='lit';
       return new T.MeshStandardMaterial({map:tex,roughness:.92,emissive:hot?0xffb550:0,
         emissiveMap:hot?tex:null,emissiveIntensity:hot?1.38:0});
     });
   }
   painted('lime','#e0ceaa','plaster');painted('red','#9b5341','roof');
   painted('oak','#6c5140','roof');painted('slate','#5d5550','roof');
   painted('lit','#ffd889','glass');painted('dark','#303b3e','glass');
   if(!s.meshes.cask)s.meshes.cask=new T.CylinderGeometry(.46,.46,1,12);
   for(let index=0;index<lots.length;index++){
     const [X,face,v]=lots[index],Z=road(X,q)-face*12,Y=roadProfile(X,q);
     const floors=v===2?3:2,roof=['oak','red','slate','red'][v];
     const wide=v===0?4.55:3.82,deep=v===1?3.7:4.18;
     const top=3.3+3*(floors-1),rise=v===3?6:5.15;
     const oak=0x604332,trim=0x513629,plaster=[0xfbf4e5,0xe5caa5,0xe7daca,0xd9ad84][v];
     let serial=0;const rnd=()=>w.hash(index+q,++serial,5146);
     function box(id,x,y,z,sx,sy,sz,color=0xffffff,rz=0,rx=0,geo='wood'){
       const k=id+'/'+geo;
       (batches[k]??=[]).push({x:X+face*x,y:Y+y,z:Z+face*z,sx,sy,sz,color,rz:face*rz,rx:face*rx});
     }
     function beam(a,b,y,h,z,width=.16){
       box('timber',(a+b)/2,(y+h)/2,z,Math.hypot(b-a,h-y),width,.17,trim,Math.atan2(h-y,b-a));
     }
     function windowAt(x,y,z,width=1.1,height=1.55,side=false){
       const light=rnd()>.49?'lit':'dark';
       if(side){
         box('timber',x,y,z,.14,height+.24,width+.23,trim);
         box(light,x+Math.sign(x)*.092,y,z,.07,height,width);
       }else{
         box('timber',x,y,z,width+.24,height+.24,.14,trim);
         box(light,x,y,z+Math.sign(z)*.098,width,height,.075);
         box('timber',x,y-height*.5-.12,z,width+.39,.135,.37,oak);
         box('timber',x,y,z+Math.sign(z)*.164,.07,height,.065,trim);
       }
     }
     // Rough stone plinth and a jettied storey above the street.
     const a=wide-.52,d=deep-.55;
     block(X,Y+1.6,Z,a*2,3.3,d*2);
     box('lime',0,1.61,0,2*a,3.22,2*d,plaster);
     for(let j=-1;j<3;j++)for(const sign of [-1,1]){
       for(let i=0;i<10;i++){
         const tint=rnd()<.5?0xa79e88:0x898b7a;
         const px=(i-4.5)*2*a/10;
         if(sign<0||abs(px)>.82)box('stone',px,j*.33+.14,sign*d,a*.197,.322,.28,tint);
         box('stone',sign*a,j*.33+.14,(i-4.5)*2*d/10,.29,.322,d*.198,tint);
       }
     }
     for(let f=0;f<floors;f++){
       const y=f===0?0:3.3+(f-1)*3,L=f?wide:a,D=f?deep:d;
       if(f)box('lime',0,y+1.49,0,2*L,2.98,2*D,plaster);
       for(const sign of [-1,1]){
         const z=sign*(D+.065);
         box('timber',0,y+.12,z,L*2+.3,.26,.24,trim);
         box('timber',0,y+2.95,z,L*2+.3,.23,.26,trim);
         box('timber',sign*L,y+.12,0,.23,.24,D*2,trim);
         box('timber',sign*L,y+2.96,0,.23,.27,D*2,trim);
         for(let i=-2;i<=2;i++){
           box('timber',L*i/2,y+1.53,z,.195,3.06,.21,oak);
           box('timber',sign*(L+.045),y+1.53,D*i/2,.2,3.06,.19,oak);
         }
         for(const side of [-1,1]){
           const px=L*.75*side;
           windowAt(px,y+1.69,z+sign*.09,1.03,1.42);
           windowAt(sign*(L+.13),y+1.66,D*.25*side,.97,1.36,true);
           if(f||sign<0)beam(side*.13,side*(L/2-.1),y+.28,y+2.84,z+sign*.07);
           box('timber',sign*(L+.105),y+1.5,side*.75*D,.16,3.25,.17,oak,0,side*.48);
         }
       }
     }
     // Recessed boarded door with forged straps, knob and sandstone steps.
     box('timber',0,1.36,d+.11,1.72,2.74,.24,0x35231c);
     for(let i=-3;i<=3;i++)box('timber',i*.19,1.38,d+.27,.178,2.39,.12,0x896344);
     for(const h of [.62,2.14])box('stone',-.12,h,d+.345,1.13,.093,.06,0x2e2b29);
     box('stone',.46,1.4,d+.41,.1,.17,.13,0xb48b41);
     for(let i=0;i<3;i++)box('stone',0,.27-i*.105,d+.56+i*.39,2.1+i*.13,.19,.46,0xb3ab91);
     // Repeated triangular infill with diagonal timber framing.
     for(let i=0;i<30;i++){
       const width=wide*2*(1-(i+.48)/30);
       box('lime',0,top+rise*(i+.5)/30,0,width,rise/30+.005,deep*2,plaster);
     }
     for(const side of [-1,1]){
       const z=side*(deep+.12);
       box('timber',0,top,z,wide*2+.35,.27,.31,trim);
       box('timber',0,top+rise/2,z,.2,rise,.19,trim);
       box('timber',0,top+rise*.49,z,wide*1.08,.19,.2,trim);
       for(const sign of [-1,1]){
         beam(0,wide*sign,top+rise,top,z,.23);
         beam(sign*wide*.94,sign*wide*.5,top+.11,top+rise*.47,z,.16);
         box('timber',sign*wide*.49,top+rise*.25,z,.17,rise*.51,.26,oak);
         windowAt(sign*wide*.25,top+1.27,z+side*.12,.82,1.27);
       }
     }
     // Steep roofs flare at the eaves. Individual panels follow the pitch.
     const roofY=t=>top+rise*(1-t)-.41*sin(Math.PI*t);
     for(const side of [-1,1])for(let i=0;i<4;i++){
       const u=i*.28,v=(i+1)*.28,dy=roofY(v)-roofY(u);
       const angle=side*Math.atan2(dy,wide*(v-u));
       for(let j=0;j<4;j++){
         const depth=(deep+.62)*.5;
         box(roof,side*wide*(u+v)/2,(roofY(u)+roofY(v))/2+.22,(j-1.5)*depth,
           Math.hypot(wide*(v-u),dy)+.055,.22,depth+.006,0xffffff,angle);
       }
     }
     box('timber',0,top+rise+.33,0,.35,.32,deep*2+1.55,0x946f4a);
     // Projecting roof dormer on both roof faces.
     for(const side of [-1,1]){
       const xx=side*wide*.77,yy=top+2.19;
       box('lime',side*wide*.57,yy,0,wide*.52,2.05,1.72,plaster);
       windowAt(side*wide*.84,yy,.01,1.06,1.32,true);
       for(const k of [-1,1]){
         box('timber',xx,yy,.84*k,.54,2.1,.15,oak);
         box(roof,side*wide*.55,yy+1.28,k*.54,wide*.73,.19,1.51,0xffffff,0,k*.7);
       }
     }
     for(let i=-2;i<Math.ceil((top+rise+.35)/.36);i++){
       const x=-a+.5,z=-d*.6;
       box('stone',x,i*.36,z,1.11,.35,1.05,rnd()>.4?0x9e9684:0x827a6e);
       box('stone',x+(i%2)*.21,i*.36,z+.528,.53,.34,.09,0xac9f87);
     }
     box('stone',-a+.5,top+rise+.46,-d*.6,1.34,.25,1.27,0x7c7665);
     box('stone',-a+.5,top+rise+.65,-d*.6,.72,.33,.74,0x342b26);
     if(v===1||v===3){
       const z=deep+1.12;
       box('timber',0,3.19,z,wide*2+.4,.25,2.58,oak);
       box('timber',0,4.28,z+1.18,wide*2+.35,.15,.17,trim);
       for(let i=-10;i<=10;i++)box('timber',i*wide/10,3.78,z+1.18,.085,.99,.085,oak);
       for(const k of [-1,1]){
         box('timber',k*wide,1.61,z+1.12,.28,3.25,.27,trim);
         block(X+face*k*wide,Y+1.6,Z+face*(z+1.12),.3,3.3,.3);
         beam(k*wide,k*(wide-1.12),1.99,3.1,z+1.1);
       }
     }
     for(let i=0;i<3;i++){
       const x=1.72+i*.68,z=d+.72+i%2*.61;
       box('timber',x,.54,z,1,1.07,1,0xa57c51,0,0,'cask');
       for(const h of [.18,.86])box('stone',x,h,z,1.04,.078,1.04,0x383638,0,0,'cask');
     }
     // Lantern and hanging guild board.
     const bx=-a*.65;
     box('timber',bx,2.78,d+1.23,.14,.17,2.65,trim);
     for(const k of [-1,1])box('stone',bx+k*.46,2.5,d+2.26,.044,.62,.045,0x302b2a);
     box('timber',bx,2.05,d+2.26,1.51,.69,.13,oak);
     box('lit',.99,2.34,d+.42,.24,.41,.24);
     for(const h of [2.1,2.59])box('stone',.99,h,d+.42,.35,.09,.35,0x40342e);
     const canvas=document.createElement('canvas');canvas.width=512;canvas.height=192;
     const g=canvas.getContext('2d');g.fillStyle='#49331f';g.fillRect(0,0,512,192);
     g.strokeStyle='#c19e60';g.lineWidth=5;g.strokeRect(9,9,494,174);
     g.fillStyle='#f8dfa5';g.textAlign='center';g.font='bold 59px Georgia';
     g.fillText(['Värdshus','Smedja','Köpman','Bryggeri'][v],256,117,464);
     const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
     const board=new T.Mesh(new T.BoxGeometry(1.43,.61,.03),new T.MeshStandardMaterial({map}));
     board.position.set(X+face*bx,Y+2.05,Z+face*(d+2.34));board.rotation.y=face<0?Math.PI:0;
     board.userData.owned=true;group.add(board);
   }
   for(const key in batches){
     const [mat,geo]=key.split('/');
     instances(w,group,s.meshes[geo],s.mats[mat],batches[key]);
   }
 }

 function createRoads(w,s){
   const T=w.T;
   for(const q of lanes){
     const group=new T.Group();group.name='Kungsvägen '+q;
     w.scene.add(group);s.objects.push(group);
     village(w,s,q,group,block);
     const beams=[],stones=[],blocks=[],iron=[];
     const wood=(x,y,z,sx,sy,sz,color=0x775335,rx=0,ry=0,rz=0)=>
       beams.push({x,y,z,sx,sy,sz,color,rx,ry,rz});
     function block(){}
     const {mid,span,y}=BRIDGE;
     const length=2*span+2,left=mid-span-1;
     const rand=k=>w.hash(q,k,10083);
     // Raised, pegged timber deck with trusses and double handrails.
     for(let i=0;i<length*3;i++){
       const x=left+(i+.5)/3;
       wood(x,y-.105,q,.325,.21,4.64+rand(i)*.14,rand(i)>.5?0x896847:0x795d43);
       for(const sign of [-1,1])iron.push({x,y:y+.006,z:q+sign*1.8,sx:.04,sy:.018,sz:.04,color:0x332f2b});
     }
     for(const sign of [-1,1]){
       const z=q+sign*2.13;
       wood(mid,y-.4,z,length,.49,.32);
       block(mid,y+.48,z,length,1.1,.2);
       for(const h of [.48,1.02])wood(mid,y+h,z,length,.12,.14);
       for(let i=0;i<=length;i+=2){
         const x=left+i;
         wood(x,y+.43,z,.19,1.55,.19);
         if(i%4===0){
           const bed=height(x,z)-.6;
           wood(x,(bed+y)/2,z,.43,Math.max(.4,y-bed),.43,0x543c2d);
           for(const k of [-1,1])wood(x+k*.79,y-1.18,z,2.24,.24,.25,0x584434,0,0,k*.78);
         }
       }
     }
     // Broken walls with staggered joints, battlements and arrow slits.
     let serial=5000;
     function wall(x,z,along,count,rows,base,style){
       const depth=style==='house'?.51:1.05;
       for(let i=0;i<count;i++){
         const t=i-count/2+.5;
         const height=style==='tower'?rows-(i%2)*2:
           Math.max(1,Math.round(rows*(.55+.29*sin(i*.61)+.32*rand(++serial))));
         if(style==='gate'&&abs(t)<2.3)continue;
         const X=x+(along?t:0),Z=z+(along?0:t);
         block(X,base+height*.22,Z,along?1:depth,height*.44,along?depth:1);
         for(let j=-1;j<height;j++){
           if(style==='tower'&&i===3&&j>=6&&j<10)continue;
           const offset=(j%2)*.21;
           const a=rand(++serial),b=rand(++serial);
           blocks.push({x:X+(along?offset:0),z:Z+(along?0:offset),
             y:base+.44*(j+.5),sx:along?.99:depth+a*.08,sy:.435,sz:along?depth+b*.08:.99,
             rx:(b-.5)*.025,ry:(a-.5)*.065,rz:(a-.5)*.025,
             color:j<2&&b>.36?0x737859:a<.33?0x928e81:a<.7?0x777873:0xa29a88});
         }
       }
     }
     const cx=CASTLE_X,cz=road(cx,q)-21,base=roadProfile(cx,q);
     wall(cx,cz+12,true,24,12,base,'gate');
     wall(cx,cz-12,true,24,16,base,'keep');
     for(const side of [-1,1]){
       wall(cx+side*12,cz,false,24,13,base,'keep');
       const tx=cx+side*8,tz=cz+8;
       for(const k of [-1,1]){
         wall(tx+k*3,tz,false,6,side===1?22:18,base,'tower');
         wall(tx,tz+k*3,true,6,side===1?22:18,base,'tower');
       }
     }
     // A semicircular gateway open through the centre.
     for(let i=0;i<13;i++){
       const a=(i+.5)*Math.PI/13;
       blocks.push({x:cx+2.44*cos(a),y:base+2.75+2.44*sin(a),z:cz+12,
         sx:.92,sy:.59,sz:1.24,rz:a,color:0xa69d86});
     }
     for(const k of [-1,1]){
       blocks.push({x:cx+k*2.44,y:base+1.38,z:cz+12,sx:.93,sy:2.76,sz:1.19,color:0x978c78});
       block(cx+k*2.44,base+1.38,cz+12,.93,2.76,1.19);
     }
     // Medieval croft, ruined hearth, exposed rafters and a partial shingle roof.
     const hx=CROFT_X,hz=road(hx,q)+11,hy=roadProfile(hx,q);
     wall(hx,hz-3,true,10,4,hy,'gate');wall(hx,hz+3,true,10,4,hy,'house');
     for(const k of [-1,1]){
       wall(hx+k*5,hz,false,6,5,hy,'house');
       wood(hx,hy+3,hz+k*3,10.6,.25,.26);
       for(const i of [-5,-2,2,5]){
         wood(hx+i,hy+1.5,hz+k*3,.25,3.1,.25);
         block(hx+i,hy+1.5,hz+k*3,.25,3.1,.25);
       }
       for(let i=-5;i<=5;i+=2){
         if(i===3&&k===1)continue;
         wood(hx+i,hy+4.08,hz+k*1.56,.2,.21,3.86,0x59432f,k*.61);
       }
       for(let i=0;i<16;i++)for(let j=0;j<9;j++){
         if(rand(++serial)<.08||i>8+rand(++serial)*9)continue;
         wood(hx-5+i*.35,hy+5.33-j*.27,hz+k*(.15+j*.385),.341,.075,.54,
           rand(++serial)>.5?0x72634d:0x594d41,k*.61);
       }
     }
     wood(hx,hy+5.2,hz,10.6,.24,.32);
     wall(hx-3,hz+1,true,2,13,hy,'tower');
     for(let i=0;i<130;i++){
       const a=rand(++serial)*tau,r=5+rand(++serial)*8,X=cx+r*cos(a),Z=cz+r*sin(a);
       if(abs(X-cx)<2.5)continue;
       const scale=.12+rand(++serial)*.45;
       stones.push({x:X,y:base+.04,z:Z,sx:scale,sy:scale*.73,sz:scale*1.25,ry:a,color:0x807d6d});
     }
     // Follow the rendered terrain triangles with paired wagon ruts.
     for(const k of [-1,1]){
       const verts=[],idx=[];
       for(let i=0;i<=640;i++){
         const x=-160+i*.5,z=road(x,q)+k*.82+.06*sin(x/3);
         for(const edge of [-.095,.095])verts.push(x,height(x,z+edge)+.06,z+edge);
         const a=i*2;
         if(i&&abs(x-mid)>span+1.6)idx.push(a-2,a-1,a,a,a-1,a+1);
       }
       const geo=new T.BufferGeometry();
       geo.setAttribute('position',new T.Float32BufferAttribute(verts,3));geo.setIndex(idx);
       geo.computeVertexNormals();
       const rut=new T.Mesh(geo,new T.MeshStandardMaterial({color:0x46311d,roughness:1,transparent:true,opacity:.64}));
       rut.userData.owned=true;group.add(rut);
     }
     function sign(x,z,label){
       const h=w.getGroundHeight(x,z);
       wood(x,h+1.28,z,.16,2.65,.16);
       block(x,h+1.28,z,.18,2.65,.18);
       const c=document.createElement('canvas');c.width=768;c.height=160;
       const g=c.getContext('2d');g.fillStyle='#725336';g.fillRect(0,0,768,160);
       for(let i=0;i<500;i++){
         g.fillStyle=rand(++serial)>.5?'#28150527':'#ffe8bd1f';
         g.fillRect(rand(++serial)*768,rand(++serial)*160,rand(++serial)*260,2);
       }
       g.fillStyle='#ead5a1';g.font='bold 66px Georgia';g.textAlign='center';g.fillText(label,384,103,715);
       const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
       const face=new T.Mesh(new T.BoxGeometry(2.55,.54,.1),new T.MeshStandardMaterial({map}));
       face.position.set(x,h+2,z+.11);face.userData.owned=true;group.add(face);
     }
     sign(-13,q-3.6,'← Borgen   •   Bron →');
     sign(-60,road(-60,q)-3.6,'← Borgen   •   Torpet →');
     sign(mid-span-4,q-3.7,'Stenån  →');
     sign(mid+span+6,q-3.7,'← Kungsvägen');
     instances(w,group,s.meshes.wood,s.mats.timber,beams);
     instances(w,group,s.meshes.wood,s.mats.stone,blocks);
     instances(w,group,s.meshes.stone,s.mats.stone,stones);
     instances(w,group,s.meshes.wood,s.mats.stone,iron);
     const cart=new T.Group(),wheels=[];
     const parts=[];
     for(let i=-3;i<=3;i++)parts.push({x:0,y:.8,z:i*.19,sx:2.42,sy:.12,sz:.18,color:0x795230});
     for(const k of [-1,1]){
       for(let i=0;i<3;i++)parts.push({x:0,y:.97+i*.21,z:k*.67,sx:2.5,sy:.19,sz:.08,color:0x996335});
       for(const a of [-1,1]){
         parts.push({x:a,y:1.18,z:k*.71,sx:.12,sy:.94,sz:.09,color:0x513724});
         const wheel=new T.Group();wheel.position.set(a*.82,.56,k*.84);
         const ring=new T.Mesh(s.meshes.ring,s.mats.rim??=Object.assign(s.mats.timber.clone(),{color:new T.Color(0x7a5236)}));wheel.add(ring);
         const spokes=[];
         for(let i=0;i<6;i++)spokes.push({x:0,y:0,z:0,sx:1,sy:.04,sz:.055,rz:i*Math.PI/6,color:0x68452b});
         spokes.push({x:0,y:0,z:0,sx:.18,sy:.18,sz:.24,color:0x433222});
         instances(w,wheel,s.meshes.wood,s.mats.timber,spokes);
         cart.add(wheel);wheels.push(wheel);
       }
       parts.push({x:k*.82,y:.56,z:0,sx:.15,sy:.15,sz:1.91,color:0x453226});
     }
     for(let i=0;i<5;i++)parts.push({x:(i%3)*.65-.67,y:1.08+Math.floor(i/3)*.45,z:0,
       sx:.61,sy:.44,sz:1.07,color:0x987650});
     instances(w,cart,s.meshes.wood,s.mats.timber,parts);
     group.add(cart);s.carts.push({cart,wheels,q,x:q===0?-9:11,dir:1,spin:0});
   }
 }

// Whole trees as single geometries (the server owns every tree, so they stay choppable).
export function treeSet(species){
  const s=init(w),spruce=species==='spruce',birch=species==='birch',h=birch?11:15.5,width=birch?.5:.72;
  const o=new THREE.Object3D(),pos=[],nor=[],uv=[],n=spruce?33:birch?24:20,base=spruce?.2:birch?.36:.55;
  const src=s.meshes[species].toNonIndexed(),sp=src.attributes.position,su=src.attributes.uv,v=new THREE.Vector3();
  const r=k=>w.hash(k,species.length,770);
  for(let i=0;i<n;i++){
    const t=i/n,len=h*.19*(.76+r(i)*.37)*(spruce?1-.84*t:.42+.58*sin(Math.PI*t));
    o.position.set(0,h*(base+t*(1-base)),0);o.rotation.set((r(i+80)-.5)*.72,i*2.39996,(r(i+160)-.5)*.2);
    o.scale.set(len,len,len*(spruce?1.32:1.86));o.updateMatrix();
    for(let k=0;k<sp.count;k++){
      v.fromBufferAttribute(sp,k).applyMatrix4(o.matrix);pos.push(v.x,v.y,v.z);uv.push(su.getX(k),su.getY(k));
      v.y=Math.hypot(v.x,v.z)*.9+.5;v.normalize();nor.push(v.x,v.y,v.z);
    }
  }
  const leaf=new THREE.BufferGeometry();
  leaf.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  leaf.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
  leaf.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  const trunk=new THREE.CylinderGeometry(width*.12,width*.55,h+.4,9).translate(0,h/2-.2,0);
  return {trunk,leaf,mat:s.mats[species],bark:s.mats.bark};
}
export function buildKingsRoad(scene){ w.scene=scene;createRoads(w,init(w)); }
export function updateKingsRoad(dt,night){
  const s=w.kr;if(!s)return;
  s.clock.value+=Math.min(dt,.1);
  if(s.mats.lit)s.mats.lit.emissiveIntensity=.12+night*1.3;   // windows glow after dark
  for(const c of s.carts){
    // position comes from the clock, so everyone sees the cart in the same place
    const A=-130,B=118,L=B-A,d=(Date.now()/1000*1.55)%(2*L);
    c.x=d<L?A+d:B-(d-L);
    const point=x=>groundAt(x,road(x,c.q)),z=road(c.x,c.q),a=point(c.x-.82),b=point(c.x+.82);
    const dz=road(c.x+.82,c.q)-road(c.x-.82,c.q);
    c.cart.position.set(c.x,(a+b)*.5+.025,z);
    c.cart.rotation.set(0,-Math.atan2(dz,1.64),Math.atan2(b-a,Math.hypot(1.64,dz)),'YXZ');
    for(const wheel of c.wheels)wheel.rotation.z=-c.x/.54;
  }
}
