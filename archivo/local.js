// Volver al selector desde la pausa y el título, también en los primeros builds.
const menus = new MutationObserver(() => {
  const targets = document.querySelectorAll('.m-nav,.m-btns');
  if (targets.length < 2) return;
  menus.disconnect();
  for (const menu of targets) {
    const button = document.createElement('button');
    button.className = 'mb';
    button.textContent = 'Inicio';
    button.style.color = '#5dffe3';
    button.onclick = () => location.replace('../../index.html');
    menu.style.overflowY = 'auto';
    menu.append(button);
  }
});
menus.observe(document.documentElement,{childList:true,subtree:true});

// El navegador permite scripts locales pero bloquea fetch de archivos file://.
// Cada GLB se carga bajo demanda y se entrega al analizador original de Three.
window.prepararModelos = async function (models) {
  if (!Object.keys(models).length) return;
  const {GLTFLoader} = await import('three/addons/loaders/GLTFLoader.js');
  const original = GLTFLoader.prototype.loadAsync, pending = new Map();
  window.helioGLB = (id,data) => {
    const transfer = pending.get(id);
    if (!transfer) return;
    try {
      const raw = atob(data), bytes = new Uint8Array(raw.length);
      for (let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i);
      transfer.resolve(bytes.buffer);
    } catch (e) { transfer.reject(e); }
  };
  GLTFLoader.prototype.loadAsync = async function (url,progress) {
    const id = models[decodeURIComponent(url)];
    if (!id) return original.call(this,url,progress);
    if (!pending.has(id)) {
      const script = document.createElement('script');
      const task = {};
      task.promise = new Promise((resolve,reject)=>Object.assign(task,{resolve,reject}));
      pending.set(id,task);
      script.src = '../glb/'+id+'.js';
      script.onload = script.onerror = () => {
        task.reject(Error('No se pudo leer '+url));
        script.remove();
        pending.delete(id);
      };
      document.head.append(script);
    }
    return this.parseAsync(await pending.get(id).promise,'');
  };
};
