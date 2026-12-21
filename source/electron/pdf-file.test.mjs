import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {savePdfFile} from './pdf-file.mjs';

test('PDF saving replaces a complete document and leaves no staging file',async()=>{
  const folder=await mkdtemp(path.join(tmpdir(),'gymos-pdf-test-'));
  try{
    const file=path.join(folder,'receipt.pdf');
    const original=Buffer.from('%PDF-1.4\noriginal');
    const replacement=Buffer.from('%PDF-1.4\nreplacement');
    await savePdfFile(file,original);
    await assert.rejects(savePdfFile(file,null),{code:'ERR_INVALID_ARG_TYPE'});
    assert.deepEqual(await readFile(file),original);
    await savePdfFile(file,replacement);
    assert.deepEqual(await readFile(file),replacement);

    const occupied=path.join(folder,'report.pdf');
    await mkdir(occupied);
    await writeFile(path.join(occupied,'keep.txt'),'Existing content');
    await assert.rejects(savePdfFile(occupied,replacement));
    assert.equal(await readFile(path.join(occupied,'keep.txt'),'utf8'),'Existing content');
    assert.deepEqual((await readdir(folder)).sort(),['receipt.pdf','report.pdf']);
  }finally{
    await rm(folder,{recursive:true,force:true});
  }
});
