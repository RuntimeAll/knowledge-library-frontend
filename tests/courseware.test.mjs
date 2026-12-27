import { test } from 'node:test'
import assert from 'node:assert/strict'
import { courseMenus, isCourseAdmin } from '../src/views/knowledge/courseware/navigation.js'
import { folderTree, legacyUrl } from '../src/views/knowledge/courseware/folders.js'

test('仅最高管理员能进课件管理，保留原菜单且不可重复追加',()=>{
  const base = [{ path:'/knowledge', children:[{path:'product'}] }]
  const menu = courseMenus(base,1)
  assert.deepEqual(menu[0].children.map(c=>c.path),['product','courseware'])
  assert.deepEqual(courseMenus(menu,'1'),menu)
  assert.equal(base[0].children.length,1)
  for (const value of ['admin','admin-test','01',2,'3',undefined,null]) {
    assert.equal(isCourseAdmin(value),false)
    assert.deepEqual(courseMenus(menu,value),base)
  }
})
test('目录按同级排序，移动时不可选择自己或下级',()=>{
  const folder = (id,parentId,sortOrder) => ({ id,name:id,parentId,sortOrder })
  const folders = [folder('9007199254740993123',null,2),folder('B',null,1),folder('C','B',0)]
  assert.equal(folderTree(folders)[0].children[0].id,'C')
  assert.deepEqual(folderTree(folders,'B').map(f=>f.id),['9007199254740993123'])
})
test('旧链接保持路径并编码中文和片段字符',()=>{
  assert.equal(legacyUrl('数学/A#.html'),'https://www.jpjia.cn/simple/%E6%95%B0%E5%AD%A6/A%23.html')
  assert.equal(legacyUrl('../A.html'),'')
})
