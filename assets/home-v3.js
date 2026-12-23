(function(){var m=document.getElementById("main");if(!m)return;var tabs=[].slice.call(document.querySelectorAll('.v3-toggle [role="tab"]'));
function set(mode,focus){m.setAttribute("data-mode",mode);document.body.setAttribute("data-mode",mode);tabs.forEach(function(t){var on=t.getAttribute("data-mode")===mode;t.setAttribute("aria-selected",on?"true":"false");t.tabIndex=on?0:-1;if(on&&focus)t.focus();var p=document.getElementById(t.getAttribute("aria-controls"));if(p)p.hidden=!on;});}
tabs.forEach(function(t,i){t.addEventListener("click",function(){var md=t.getAttribute("data-mode");set(md);if(history.replaceState)history.replaceState(null,"",md==="business"?"#business":location.pathname);});
t.addEventListener("keydown",function(e){if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();var n=tabs[(i+(e.key==="ArrowRight"?1:tabs.length-1))%tabs.length];set(n.getAttribute("data-mode"),true);}});});
set(location.hash==="#business"?"business":"personal");})();
