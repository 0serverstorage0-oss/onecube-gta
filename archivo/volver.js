(()=>{
 const a=document.createElement('a');
 a.href='../../index.html';
 a.textContent='‹  Inicio';
 a.style.cssText='position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147483647;color:white;background:#08101fe8;border:1px solid #ffffff50;border-radius:20px;padding:7px 15px;font:600 14px system-ui;text-decoration:none;pointer-events:auto';
 document.body.append(a);
 let timer;
 function show(){
   a.style.display='block';clearTimeout(timer);
   timer=setTimeout(()=>{if(!a.matches(":hover,:focus"))a.style.display="none"},5000)
 }
 a.onmouseleave=show;
 window.addEventListener('keydown',e=>{if(e.key==='Escape')show()},true);
 document.addEventListener('pointerlockchange',()=>document.pointerLockElement?a.style.display='none':show());
 window.addEventListener('mousemove',e=>{if(!document.pointerLockElement&&e.clientY<45)show()});
 a.onpointerdown=e=>e.stopPropagation();
 a.onclick=e=>e.stopPropagation();
 show();
})();
