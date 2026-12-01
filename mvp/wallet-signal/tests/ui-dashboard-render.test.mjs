import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {replay} from './fixtures/ui-assessment-replay.mjs';
const require=createRequire(import.meta.url),{transformSync}=require('next/dist/build/swc');
const dir=await mkdtemp(new URL('./.ui-dashboard-',import.meta.url));let Dashboard;
try{
 for(const name of ['TokenIntelligenceHUD','EvidenceHUD','HolderBubbleMap','PracticalAssessmentPanel','TokenHistoricalFacts','GlitchV11Dashboard']){
  let source=await readFile(new URL(`../app/${name}.jsx`,import.meta.url),'utf8');
  source=source.replace('"./TokenHistoricalFacts"','"./TokenHistoricalFacts.mjs"');
  source=source.replaceAll("'../lib/","'../../lib/").replace('"./EvidenceHUD"','"./EvidenceHUD.mjs"').replace('"./TokenIntelligenceHUD"','"./TokenIntelligenceHUD.mjs"');
  source=source.replaceAll('"../lib/','"../../lib/').replace('"./TokenIntelligenceHUD"','"./TokenIntelligenceHUD.mjs"').replace('"./HolderBubbleMap"','"./HolderBubbleMap.mjs"').replace('"./PracticalAssessmentPanel"','"./PracticalAssessmentPanel.mjs"');
  const {code}=transformSync(source,{filename:name+'.jsx',jsc:{parser:{syntax:'ecmascript',jsx:true},transform:{react:{runtime:'automatic'}}},module:{type:'es6'}});
  await writeFile(`${dir}/${name}.mjs`,code);
 }
 Dashboard=(await import(`${dir}/GlitchV11Dashboard.mjs`)).default;
}finally{await rm(dir,{recursive:true,force:true});}
test('each dashboard tab renders exactly one consolidated disclaimer after optional controls',()=>{
 // Selection is client state. The shared footer must live outside the selected panel.
 const props=replay(),html=renderToStaticMarkup(createElement(Dashboard,{...props,liquidity:props.reportedLiquidity},createElement('details',{className:'doom-token-tools'},'Optional creator history investigation')));
 assert.equal((html.match(/class="g11-disclaimer"/g)||[]).length,1);
 assert.equal((html.match(/not financial advice/g)||[]).length,1);
 assert.ok(html.indexOf('Optional creator history investigation')<html.indexOf('class="g11-disclaimer"'));
 assert.match(html,/<footer class="g11-disclaimer"><p>GLITCH Scanner provides evidence-based risk assessments/);
 assert.match(html,/<\/footer><\/section>$/);
});
test('token identity stays available without decorative mascot or fabricated metadata',()=>{
 const html=renderToStaticMarkup(createElement(Dashboard,{}));
 assert.match(html,/Not assessed/);assert.match(html,/Not established/);
 assert.doesNotMatch(html,/red-hooded robot mascot|header-banner.png/);assert.match(html,/Token metadata unavailable/);
 assert.match(html,/>Copy mint</);
 assert.equal((html.match(/not financial advice/g)||[]).length,1);
});

test('report identity uses matching retained metadata and avoids repeated mint fallback',()=>{
 const props=replay();const liquidity={...props.reportedLiquidity,tokenMetadata:{mint:props.result.mint,name:'Example Token',symbol:'EXAMPLE'}};
 const html=renderToStaticMarkup(createElement(Dashboard,{...props,liquidity}));
 assert.match(html,/<h2>Example Token \(EXAMPLE\)<\/h2>/);
 assert.doesNotMatch(html,/<span role=\"status\"><\/span>/);
 const duplicate=renderToStaticMarkup(createElement(Dashboard,{...props,liquidity:{...liquidity,tokenMetadata:{mint:props.result.mint,name:'Paid',symbol:'PAID'}}}));
 assert.doesNotMatch(duplicate,/ti-token-name/);assert.match(duplicate,/<h2>Paid<\/h2>/);
 assert.doesNotMatch(duplicate,/PROTECTED PREVIEW|>Full screen</);
 const wrong=renderToStaticMarkup(createElement(Dashboard,{...props,liquidity:{...liquidity,tokenMetadata:{...liquidity.tokenMetadata,mint:'wrong'}}}));
 assert.doesNotMatch(wrong,/Example Token/);
});
