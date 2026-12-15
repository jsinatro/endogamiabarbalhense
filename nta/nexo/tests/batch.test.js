'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),N=require('../batch');
const g=(name,records)=>N.parse('0 HEAD\n1 GEDC\n2 VERS 5.5.1\n1 CHAR UTF-8\n'+records.trim()+'\n0 TRLR\n',name);
test('encontra ponte indireta, nota compartilhada rigorosa, preserva mestre e homônimo',()=>{
 const a=g('A',`0 @I1@ INDI
1 NAME Pessoa /Fictícia/
1 NOTE @N1@
0 @N1@ NOTE FamilySearch ID: AAAA-001`);
 const b=g('B',`0 @I1@ INDI
1 NAME Pessoa /Fictícia/
1 _FSFTID AAAA-001
0 @I2@ INDI
1 NAME Outra /Fictícia/
1 _FSFTID BBBB-002`);
 const c=g('C',`0 @I1@ INDI
1 NAME Outra /Fictícia/
1 _FSFTID BBBB-002
0 @I2@ INDI
1 NAME Pessoa /Fictícia/
1 _FSFTID CCCC-003`);
 const r=N.consolidate([a,b,c]);assert.equal(r.report.output.INDI,3);assert.equal(r.report.counts.peopleMerged,2);assert.equal(r.report.errors.length,0);assert.match(r.text,/0 @I1@ INDI/);
});
test('fontes com mesmo XREF ficam em fichas distintas, associação ambígua usa placeholder',()=>{
 const a=g('A',`0 @I1@ INDI
1 NAME Pessoa /Fictícia/
1 SOUR @S1@
0 @S1@ SOUR
1 TITL Uma fonte
0 @S1@ SOUR
1 TITL Outra fonte`);
 const b=g('B',`0 @I1@ INDI
1 NAME Outra /Fictícia/`);
 const r=N.consolidate([a,b]);assert.equal(r.report.ambiguousSources.length,1);assert.equal(r.report.output.SOUR,3);assert.match(r.text,/1 SOUR @S1@/);assert.match(r.text,/0 @S1@ SOUR\n1 TITL Fonte ambígua/);assert.match(r.text,/1 TITL Uma fonte/);assert.match(r.text,/1 TITL Outra fonte/);assert.deepEqual(r.report.errors,[]);
});
test('sexo incompatível não permite fusão: dados distintos ficam preservados',()=>{
 const a=g('A',`0 @I1@ INDI
1 NAME A
1 SEX F
1 _FSFTID AAAA-001`);
 const b=g('B',`0 @I1@ INDI
1 NAME B
1 SEX M
1 _FSFTID AAAA-001`);
 const r=N.consolidate([a,b]);assert.equal(r.report.output.INDI,2);assert.equal(r.report.unmergedIdentities.length,1);
});
test('funde casal pelo ID familiar sem misturar homônimos e preserva um filho novo',()=>{
 const a=g('A',`0 @I1@ INDI
1 NAME A
1 _FSFTID AAAA-001
1 FAMS @F1@
0 @I2@ INDI
1 NAME B
1 _FSFTID BBBB-002
1 FAMS @F1@
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 _FSFTID FFFF-001`);
 const b=g('B',`0 @I1@ INDI
1 NAME A
1 _FSFTID AAAA-001
1 FAMS @F2@
0 @I2@ INDI
1 NAME B
1 _FSFTID BBBB-002
1 FAMS @F2@
0 @I3@ INDI
1 NAME C
1 FAMC @F2@
0 @F2@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 _FSFTID FFFF-001`);
 const r=N.consolidate([a,b]);assert.equal(r.report.output.FAM,1);assert.equal(r.report.output.INDI,3);assert.equal(r.report.counts.familiesMerged,1);assert.deepEqual(r.report.errors,[]);
});
test('ciclo complementar é suspenso com rastreabilidade, sem remover vínculo mestre',()=>{
 const a=g('A',`0 @I1@ INDI
1 NAME A
1 _FSFTID AAAA-001
1 FAMS @F1@
0 @I2@ INDI
1 NAME B
1 _FSFTID BBBB-002
1 FAMC @F1@
0 @F1@ FAM
1 HUSB @I1@
1 CHIL @I2@`);
 const b=g('B',`0 @I1@ INDI
1 NAME A
1 _FSFTID AAAA-001
1 FAMC @F2@
0 @I2@ INDI
1 NAME B
1 _FSFTID BBBB-002
1 FAMS @F2@
0 @F2@ FAM
1 HUSB @I2@
1 CHIL @I1@`);
 const r=N.consolidate([a,b]);assert.equal(r.report.cycleQuarantine.length,1);assert.match(r.text,/1 _NEXO_CHIL @I1@/);assert.match(r.text,/1 CHIL @I2@/);assert.deepEqual(r.report.errors,[]);
});
test('divergência de data de nascimento é mantida como alternativa',()=>{
 const a=g('A',`0 @I1@ INDI
1 NAME A
1 _FSFTID AAAA-001
1 BIRT
2 DATE 1800`);
 const b=g('B',`0 @I2@ INDI
1 NAME A
1 _FSFTID AAAA-001
1 BIRT
2 DATE 1801`);
 const r=N.consolidate([a,b]);assert.match(r.text,/1 BIRT\n2 DATE 1800/);assert.match(r.text,/1 _NEXO_ALT BIRT\n2 DATE 1801/);
});
test('diagnóstico não trata menções, agrupamentos ou nomes iguais como ponte familiar',()=>{
 const a=g('Mestre',`0 @A@ INDI
1 NAME Anc ancestral
1 _FSFTID AAAA-001
1 FAMS @F@
0 @B@ INDI
1 NAME Descendente
1 FAMC @F@
0 @C@ INDI
1 NAME Testemunha
1 NOTE @N@
0 @N@ NOTE Pessoa identificada por menção documental; identidade e parentesco ainda sujeitos a revisão.
0 @F@ FAM
1 HUSB @A@
1 CHIL @B@`);
 const b=g('Ramo',`0 @A@ INDI
1 NAME Anc ancestral
1 _FSFTID AAAA-001
1 FAMS @F@
0 @B@ INDI
1 NAME Descendente novo
1 FAMC @F@
1 SOUR @S@
0 @C@ INDI
1 NAME Testemunha
0 @D@ INDI
1 NAME Saraivas do Crato
1 NOTE Crivo — agrupamento nominal de pesquisa no GEDCOM complementar
0 @F@ FAM
1 HUSB @A@
1 CHIL @B@
0 @S@ SOUR
1 TITL Documento de teste`);
 const q=N.consolidate([a,b]).report.quality;
 assert.equal(q.counts['menção documental'],1);
 assert.equal(q.counts['agrupamento nominal'],1);
 assert.equal(q.counts['ramo sem ponte'],1);
 assert.equal(q.counts['candidato à revisão'],1);
 assert.equal(q.counts['mestre com vínculo'],2);
});
test('lê a versão GEDC, e não a versão do software Gramps',()=>{
 const a=N.parse('0 HEAD\n1 SOUR Gramps\n2 VERS 6.0.8\n1 GEDC\n2 VERS 5.5.1\n1 CHAR UTF-8\n0 @I@ INDI\n1 NAME A\n0 TRLR\n','Gramps');
 assert.equal(a.version,'5.5.1');assert.doesNotThrow(()=>N.consolidate([a,g('B','0 @I@ INDI\n1 NAME B')]));
});
