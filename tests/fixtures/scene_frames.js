export function frame(time=1000,overrides={}) {
 const eye={x:0,y:65.62,z:0},target={x:0,y:65,z:5,block:'minecraft:stone',hit:{x:0,y:65.62,z:5},distance:5};
 const rays=Array.from({length:49},()=>({type:'miss',direction:{x:0,y:0,z:1}}));
 rays[24]={type:'block',direction:{x:0,y:0,z:1},block:{x:0,y:65,z:5},hit:target.hit,distance:5};
 return {connected_to_world:true,player_uuid:'andy',dimension:'minecraft:overworld',sample_id:time,context_id:1,
  observed_at_ms:time,x:0,y:64,z:0,on_ground:true,touching_water:false,swimming:false,current_screen:'none',
  client_keys:{forward:false,backward:false,left:false,right:false,jump:false},
  environment_perception:{valid:true,coverage:1,sample_id:time,context_id:1,observed_at_ms:time,
   view:{valid:true,coverage:1,observed_at_ms:time,eye,rays,blocks:[target],scene:{
    schema:'andy_observed_scene_geometry_v1',feet:{x:0,y:64,z:0},body_width:.6,body_height:1.8,
    floor:Array(9).fill('support'),head:Array(9).fill('clear'),body:Array(27).fill('clear'),
    forward:Array.from({length:8},(_,i)=>({distance:(i+1)*.5,state:'support'})),
    landings:[{position:{x:0,y:63,z:2},capacity:1,clearance_known:1,clearance_clear:1,blocked:false}]
   }}},...overrides};
}
