'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Arte do cristal espectral (logo-sem-texto.png, reduzida por scripts/make-logo-assets.py).
function crystalBase64() {
  try {
    return fs.readFileSync(path.join(__dirname, 'splash', 'crystal-splash.png')).toString('base64');
  } catch {
    return '';
  }
}

// Without "go" it is the still frame; with "go", the name animation.
function splashHtml(o = {}) {
  const W = o.width ?? 520;
  const H = o.height ?? 330;
  const img = crystalBase64();
  const art = img
    ? `<img class="art" src="data:image/png;base64,${img}" alt="" />`
    : `<div class="art-fallback"></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:transparent;-webkit-user-select:none;cursor:default}
body{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;font-family:'Segoe UI',system-ui,sans-serif}
.glow{position:absolute;inset:0;background:radial-gradient(circle at 50% 40%,rgba(45,212,191,.28),rgba(56,189,248,.10) 32%,transparent 58%)}
.wrap{position:relative;display:flex;flex-direction:column;align-items:center}
.art{height:238px;width:auto;border-radius:18px;transform-origin:50% 20%;filter:drop-shadow(0 10px 28px rgba(45,212,191,.35))}
.art-fallback{height:238px;width:238px;border-radius:18px;background:radial-gradient(circle at 50% 40%,rgba(45,212,191,.5),transparent 70%)}
.title{margin-top:10px;font-size:26px;font-weight:700;letter-spacing:.16em;color:#f0fdfa;text-shadow:0 0 18px rgba(45,212,191,.55),0 2px 18px rgba(0,0,0,.85);white-space:nowrap;opacity:0;padding-left:.2em}
.rule{width:300px;height:2px;margin-top:10px;border-radius:2px;background:linear-gradient(90deg,transparent,#2dd4bf,#67e8f9,#2dd4bf,transparent);box-shadow:0 0 12px rgba(45,212,191,.6);transform:scaleX(0)}
body.go .glow{animation:pulse 1.6s ease-out}
body.go .art{animation:sway 3.4s ease-in-out infinite}
body.go .title{animation:title 1s .25s cubic-bezier(.2,.8,.2,1) forwards}
body.go .rule{animation:rule .9s .6s cubic-bezier(.2,.8,.2,1) forwards}
body.out{animation:out .32s ease-in forwards}
@keyframes pulse{0%{filter:none}35%{filter:brightness(1.9)}100%{filter:none}}
@keyframes sway{0%,100%{transform:rotate(-1.1deg) scale(1)}50%{transform:rotate(1.1deg) scale(1.015)}}
@keyframes title{from{opacity:0;transform:translateY(10px);letter-spacing:.5em}to{opacity:1;transform:none;letter-spacing:.2em}}
@keyframes rule{to{transform:scaleX(1)}}
@keyframes out{to{opacity:0}}
</style></head><body><div class="glow"></div><div class="wrap">${art}<div class="title">REFÚGIO DO EXILADO</div><div class="rule"></div></div></body></html>`;
}

module.exports = { splashHtml };
