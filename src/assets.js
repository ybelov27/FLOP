// Preload only the meshes and maps needed by the 3D stage. The environment maps
// and audio start independently when their scenes or audio contexts go live.
let active=0,finished=0,total=0
const queue=[]
let update=()=>{}
export function onAssetProgress(callback){
  update=callback
}
export function loadAsset(loader,url){
  total++
  return new Promise((resolve,reject)=>{
    queue.push(async()=>{
      try{
        let result
        try{
          result=await loader.loadAsync(url)
        }catch{
          // One dropped connection should not require a new game page.
          await new Promise(done=>setTimeout(done,320))
          result=await loader.loadAsync(url)
        }
        update(++finished/total)
        resolve(result)
      }catch(err){
        reject(err)
      }finally{
        active--
        pump()
      }
    })
    pump()
  })
}
function pump(){
  while(active<8&&queue.length){
    active++
    queue.shift()()
  }
}
