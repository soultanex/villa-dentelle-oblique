import * as T from 'three'
import {Capsule} from 'three/addons/math/Capsule.js'
import {Octree} from 'three/addons/math/Octree.js'

export const EYE=1.68
const STEP=.222,RADIUS=.275
const down=new T.Vector3(0,-1,0)

// Split by triangle centroid once, without duplicating large floor or glazing faces
// at spatial boundaries. These CPU-only buffers never enter the rendering scene.
function collisionTree(flat){
 if(!flat?.length||flat.length%9)throw Error('Invalid collision triangles')
 const geometry=new T.BufferGeometry()
 geometry.setAttribute('position',new T.Float32BufferAttribute(flat,3))
 const p=geometry.attributes.position
 const faces=[]
 for(let i=0;i<p.count;i+=3){
  const tri=new T.Triangle()
  tri.a.fromBufferAttribute(p,i)
  tri.b.fromBufferAttribute(p,i+1)
  tri.c.fromBufferAttribute(p,i+2)
  if(tri.getArea()<1e-10)continue
  tri.mid=tri.getMidpoint(new T.Vector3())
  faces.push(tri)
 }
 function build(items){
  const bounds=new T.Box3()
  for(const f of items)bounds.expandByPoint(f.a).expandByPoint(f.b).expandByPoint(f.c)
  if(items.length<=12)return {bounds,items}
  const size=bounds.getSize(new T.Vector3())
  const axis=size.x>size.z?(size.x>size.y?'x':'y'):(size.z>size.y?'z':'y')
  items.sort((a,b)=>a.mid[axis]-b.mid[axis])
  const n=items.length>>>1
  return {bounds,left:build(items.slice(0,n)),right:build(items.slice(n))}
 }
 return build(faces)
}

export function createWalker(data){
 if(data.axis!=='gltf_y_up_m')throw Error('Unsupported collision coordinates')
 const floor=collisionTree(data.walkable),walls=collisionTree(data.solid)
 const probe=new T.Ray(new T.Vector3(),down),hit=new T.Vector3()
 const body=new Capsule(new T.Vector3(),new T.Vector3(),RADIUS)
 const contacts=new Octree(),reversed=new T.Triangle(),normal=new T.Vector3()
 const feet=new T.Vector3(),next=new T.Vector3()
 let highest=-Infinity,fall=0
 function probeNode(node){
  const {min,max}=node.bounds,o=probe.origin
  if(max.y<highest||min.y>o.y||o.x<min.x||o.x>max.x||o.z<min.z||o.z>max.z)return
  if(!node.items){probeNode(node.left);probeNode(node.right);return}
  for(const tri of node.items){
   if(probe.intersectTriangle(tri.a,tri.b,tri.c,false,hit))highest=Math.max(highest,hit.y)
  }
 }
 function floorAt(x,y,z){
  probe.origin.set(x,y+STEP,z)
  highest=-Infinity
  probeNode(floor)
  return highest
 }
 function constrain(node){
  if(!body.intersectsBox(node.bounds))return
  if(!node.items){constrain(node.left);constrain(node.right);return}
  for(const tri of node.items){
   // Thin glazing and stair guards must block both directions of travel.
   tri.getNormal(normal)
   if(Math.abs(normal.y)>.85)continue
   const facing=normal.dot(body.start)-normal.dot(tri.a)
   const face=facing>=0?tri:reversed.set(tri.c,tri.b,tri.a)
   const contact=contacts.triangleCapsuleIntersect(body,face)
   if(!contact||contact.depth<1e-6)continue
   const n=contact.normal
   body.start.x+=n.x*contact.depth
   body.start.z+=n.z*contact.depth
   body.end.x=body.start.x
   body.end.z=body.start.z
  }
 }
 function step(dx,dz,dt){
  next.copy(feet)
  next.x+=dx
  next.z+=dz
  body.start.copy(next).y+=STEP+RADIUS
  body.end.copy(next).y+=EYE+.105-RADIUS
  constrain(walls)
  next.x=body.start.x
  next.z=body.start.z
  const y=floorAt(next.x,next.y,next.z)
  // Walkers stop at deep drops such as the edge of the pool and the stair void.
  // Short drops use gravity. Closely spaced treads snap to prevent skipping a riser.
  if(!Number.isFinite(y)||feet.y-y>.47)return
  if(y>=feet.y-STEP){next.y=y;fall=0}
  else{
   fall=Math.min(12,fall+9.81*dt)
   next.y=Math.max(y,feet.y-fall*dt)
  }
  feet.copy(next)
 }
 function move(dx,dz,dt){
  // A long frame cannot tunnel through a single sheet of glass or skip a tread.
  const count=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.052))
  for(let i=0;i<count;i++)step(dx/count,dz/count,dt/count)
 }
 function place(x,y,z){
  const ground=floorAt(x,y,z)
  if(!Number.isFinite(ground))return false
  feet.set(x,ground,z)
  fall=0
  return true
 }
 return {feet,place,move,floorAt}
}
