const test=require('node:test');const assert=require('node:assert');const fs=require('node:fs');
const css=fs.readFileSync(__dirname+'/../style.css','utf8');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
test('papel quase branco quente #FFFCF5, sem bege/creme',()=>{
 assert.match(css,/--fundo-papel:#FFFCF5/);
 assert.doesNotMatch(css,/#FFF8EC|#FBE5BF/i);
 assert.match(html,/V6\.7\.17/);
});
