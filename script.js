import { trackModel, updateTimestamps, estimateTokens } from './metadata.js'

const LS_KEY = 'prompt_library_prompts'
const NOTES_LS_KEY = 'promptNotes'
const EXPORT_VERSION = '1.0'
const BACKUP_LS_KEY = 'prompt_library_backup'

function loadNotesAll(){
  try{
    const raw = localStorage.getItem(NOTES_LS_KEY)
    return raw ? JSON.parse(raw) : {}
  }catch(e){
    console.error('Failed to parse notes', e)
    return {}
  }
}

function saveNotesAll(obj){
  try{
    localStorage.setItem(NOTES_LS_KEY, JSON.stringify(obj))
  }catch(e){
    // rethrow so callers can handle (quota etc)
    throw e
  }
}

function getNotesFor(promptId){
  const all = loadNotesAll()
  return all[promptId] || []
}

function totalNotesCount(){
  const all = loadNotesAll()
  return Object.values(all).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0)
}

function addNoteToPrompt(promptId, text){
  if(!text || !text.trim()) return null
  const total = totalNotesCount()
  if(total >= 20){ alert('Maximum notes (20) reached. Delete a note to add more.'); return null }
  const all = loadNotesAll()
  const arr = all[promptId] || []
  const now = Date.now()
  const note = { id: 'note-' + now.toString(36), text: text.trim(), createdAt: now, updatedAt: now }
  arr.push(note)
  all[promptId] = arr
  try{ saveNotesAll(all) }catch(e){ console.error('Failed to save note', e); alert('Failed to save note. Storage may be full.'); return null }
  return note
}

function updateNoteForPrompt(promptId, noteId, newText){
  const all = loadNotesAll()
  const arr = all[promptId] || []
  const idx = arr.findIndex(n => n.id === noteId)
  if(idx === -1) return null
  arr[idx].text = newText
  arr[idx].updatedAt = Date.now()
  all[promptId] = arr
  try{ saveNotesAll(all) }catch(e){ console.error('Failed to update note', e); alert('Failed to update note.'); return null }
  return arr[idx]
}

function deleteNoteForPrompt(promptId, noteId){
  const all = loadNotesAll()
  const arr = all[promptId] || []
  const idx = arr.findIndex(n => n.id === noteId)
  if(idx === -1) return false
  arr.splice(idx,1)
  all[promptId] = arr
  try{ saveNotesAll(all) }catch(e){ console.error('Failed to delete note', e); alert('Failed to delete note.'); return false }
  return true
}

function renderNotesForPrompt(promptId, containerEl){
  containerEl.innerHTML = ''
  containerEl.className = 'notes-section'
  const notes = getNotesFor(promptId)

  const list = document.createElement('div')
  list.className = 'notes-list'
  notes.forEach(note => {
    const item = document.createElement('div')
    item.className = 'note-item'
    item.dataset.noteId = note.id

    const text = document.createElement('div')
    text.className = 'note-text'
    text.textContent = note.text
    item.appendChild(text)

    const controls = document.createElement('div')
    controls.className = 'note-controls'

    const editBtn = document.createElement('button')
    editBtn.type = 'button'
    editBtn.className = 'btn'
    editBtn.textContent = 'Edit'
    editBtn.addEventListener('click', ()=>{
      const textarea = document.createElement('textarea')
      textarea.className = 'note-edit'
      textarea.value = note.text
      textarea.rows = 3
      item.replaceChild(textarea, text)
      textarea.focus()

      controls.innerHTML = ''
      const saveBtn = document.createElement('button')
      saveBtn.type = 'button'
      saveBtn.className = 'btn primary'
      saveBtn.textContent = 'Save'
      saveBtn.addEventListener('click', ()=>{
        const updated = textarea.value
        const updatedNote = updateNoteForPrompt(promptId, note.id, updated)
        if(updatedNote){ item.classList.add('saved'); setTimeout(()=> item.classList.remove('saved'),900); renderNotesForPrompt(promptId, containerEl) }
      })
      const cancelBtn = document.createElement('button')
      cancelBtn.type = 'button'
      cancelBtn.className = 'btn'
      cancelBtn.textContent = 'Cancel'
      cancelBtn.addEventListener('click', ()=>{ renderNotesForPrompt(promptId, containerEl) })
      controls.appendChild(saveBtn)
      controls.appendChild(cancelBtn)
    })

    const delBtn = document.createElement('button')
    delBtn.type = 'button'
    delBtn.className = 'btn delete'
    delBtn.textContent = 'Delete'
    delBtn.addEventListener('click', ()=>{
      if(!confirm('Delete this note?')) return
      const ok = deleteNoteForPrompt(promptId, note.id)
      if(ok){ item.classList.add('removing'); setTimeout(()=> renderNotesForPrompt(promptId, containerEl),220) }
    })

    controls.appendChild(editBtn)
    controls.appendChild(delBtn)
    item.appendChild(controls)
    list.appendChild(item)
  })

  containerEl.appendChild(list)

  // add form
  const form = document.createElement('div')
  form.className = 'note-add'
  const ta = document.createElement('textarea')
  ta.rows = 3
  ta.placeholder = 'Add a note...'
  ta.className = 'note-input'
  form.appendChild(ta)
  const addBtn = document.createElement('button')
  addBtn.type = 'button'
  addBtn.className = 'btn primary'
  addBtn.textContent = 'Save'
  addBtn.addEventListener('click', ()=>{
    const n = addNoteToPrompt(promptId, ta.value)
    if(n){ ta.value = ''; form.classList.add('saved'); setTimeout(()=> form.classList.remove('saved'),900); renderNotesForPrompt(promptId, containerEl) }
  })
  form.appendChild(addBtn)
  containerEl.appendChild(form)
}

function loadPrompts(){
  try{
    const raw = localStorage.getItem(LS_KEY)
    return raw ? JSON.parse(raw) : []
  }catch(e){
    console.error('Failed to parse prompts', e)
    return []
  }
}

function savePrompts(list){
  localStorage.setItem(LS_KEY, JSON.stringify(list))
}

// --- Export / Import implementation ---
function isoNow(){ return new Date().toISOString() }

function buildExportData(){
  const prompts = loadPrompts()
  const notes = loadNotesAll()

  const totalPrompts = prompts.length
  // compute average rating across prompts (use prompt.rating.average when present)
  const rated = prompts.filter(p => p.rating && typeof p.rating.average === 'number')
  const averageRating = rated.length ? +(rated.reduce((s,p)=>s + (p.rating.average||0), 0) / rated.length).toFixed(2) : 0

  // most used model
  const modelCounts = {}
  prompts.forEach(p => {
    const m = (p.metadata && p.metadata.model) || 'unknown'
    modelCounts[m] = (modelCounts[m] || 0) + 1
  })
  let mostUsedModel = null
  let max = 0
  Object.keys(modelCounts).forEach(k => { if(modelCounts[k] > max){ max = modelCounts[k]; mostUsedModel = k } })

  return {
    version: EXPORT_VERSION,
    exportedAt: isoNow(),
    stats: {
      totalPrompts,
      averageRating,
      mostUsedModel: mostUsedModel || 'unknown'
    },
    prompts,
    notes
  }
}

function validateImportObject(obj){
  if(!obj || typeof obj !== 'object') throw new Error('Import file is not an object')
  if(!Array.isArray(obj.prompts)) throw new Error('Import file missing prompts array')
  // optional notes should be object
  if(obj.notes && typeof obj.notes !== 'object') throw new Error('Import notes must be an object')
}

function exportPromptsToFile(){
  try{
    const data = buildExportData()
    const json = JSON.stringify(data, null, 2)
    const blob = new Blob([json], { type: 'application/json' })
    const a = document.createElement('a')
    const ts = new Date().toISOString().replace(/[:.]/g,'-')
    a.href = URL.createObjectURL(blob)
    a.download = `prompt-library-${ts}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(a.href)
  }catch(e){
    console.error('Export failed', e)
    alert('Export failed: ' + (e && e.message ? e.message : String(e)))
  }
}

function createBackup(){
  try{
    const backup = { prompts: loadPrompts(), notes: loadNotesAll(), createdAt: isoNow() }
    try{ localStorage.setItem(BACKUP_LS_KEY, JSON.stringify(backup)) }catch(e){ console.warn('Failed to persist backup to localStorage', e) }
    return backup
  }catch(e){ throw new Error('Failed to create backup: ' + e.message) }
}

function restoreBackup(backup){
  try{
    if(!backup || typeof backup !== 'object') throw new Error('Invalid backup')
    savePrompts(backup.prompts || [])
    try{ saveNotesAll(backup.notes || {}) }catch(e){ console.warn('Failed to restore notes from backup', e) }
  }catch(e){ console.error('Restore backup failed', e); throw e }
}

function applyImportReplace(obj){
  // Replace entirely: overwrite prompts and notes
  savePrompts(obj.prompts || [])
  if(obj.notes) saveNotesAll(obj.notes)
}

function generateNewId(){
  return (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2,8))
}

function applyImportMerge(obj){
  const existing = loadPrompts()
  const existingIds = new Set(existing.map(p => p.id))
  const incoming = (obj.prompts || []).slice()
  const notes = obj.notes || {}

  // For each incoming prompt, if id collides, assign new id and map notes
  const idMap = {}
  incoming.forEach(p => {
    if(existingIds.has(p.id)){
      const newId = generateNewId()
      idMap[p.id] = newId
      p.id = newId
      // if metadata exists, ensure timestamps valid; if missing, set createdAt
      if(p.metadata && typeof p.metadata.createdAt === 'string'){
        // keep as-is if valid
      }else if(p.metadata){ p.metadata.createdAt = isoNow(); p.metadata.updatedAt = p.metadata.createdAt }
    }
  })

  // append incoming prompts
  const merged = existing.concat(incoming)
  savePrompts(merged)

  // merge notes: remap keys for any changed ids
  const existingNotes = loadNotesAll()
  Object.keys(notes).forEach(origId => {
    const targetId = idMap[origId] || origId
    const arr = existingNotes[targetId] || []
    // append notes from import, avoid ID collisions
    const incomingNotes = Array.isArray(notes[origId]) ? notes[origId] : []
    incomingNotes.forEach(n => {
      const nid = n.id && !existingNotes[targetId]?.find(x=>x.id===n.id) ? n.id : generateNewId()
      const noteCopy = Object.assign({}, n, { id: nid })
      arr.push(noteCopy)
    })
    existingNotes[targetId] = arr
  })
  saveNotesAll(existingNotes)
}

function importFromObject(obj){
  validateImportObject(obj)
  const existing = loadPrompts()
  const existingIds = new Set(existing.map(p => p.id))
  const incomingIds = new Set((obj.prompts || []).map(p => p.id))
  const duplicates = []
  incomingIds.forEach(id => { if(existingIds.has(id)) duplicates.push(id) })

  let action = 'merge'
  if(duplicates.length){
    const msg = `Import detected ${duplicates.length} duplicate prompt ID(s). Type 'replace' to overwrite existing prompts, 'merge' to keep existing and add imported (duplicates will get new IDs), or 'cancel' to abort.`
    const resp = prompt(msg, 'merge')
    if(!resp) throw new Error('Import cancelled')
    const choice = resp.trim().toLowerCase()
    if(choice === 'cancel') throw new Error('Import cancelled')
    if(choice !== 'merge' && choice !== 'replace') throw new Error('Invalid choice')
    action = choice
  }else{
    // no duplicates — still ask whether to replace or merge
    const resp = prompt("No duplicate IDs detected. Type 'replace' to replace all prompts, or 'merge' to append imported prompts.", 'merge')
    if(!resp) throw new Error('Import cancelled')
    const choice = resp.trim().toLowerCase()
    if(choice === 'cancel') throw new Error('Import cancelled')
    if(choice !== 'merge' && choice !== 'replace') throw new Error('Invalid choice')
    action = choice
  }

  const backup = createBackup()
  try{
    if(action === 'replace'){
      applyImportReplace(obj)
    }else{
      applyImportMerge(obj)
    }
    render()
    alert('Import completed successfully.')
  }catch(e){
    console.error('Import failed, restoring backup', e)
    try{ restoreBackup(backup) }catch(err){ console.error('Restore also failed', err) }
    alert('Import failed and was rolled back: ' + (e && e.message ? e.message : String(e)))
  }
}

function handleImportFile(file){
  if(!file) return
  const reader = new FileReader()
  reader.onload = function(ev){
    try{
      const text = ev.target.result
      const obj = JSON.parse(text)
      // if version mismatch, confirm
      if(!obj.version || obj.version !== EXPORT_VERSION){
        const ok = confirm(`Imported file version ${obj.version || 'unknown'} differs from app version ${EXPORT_VERSION}. Continue?`)
        if(!ok) return
      }
      importFromObject(obj)
    }catch(e){
      console.error('Failed to import file', e)
      alert('Failed to import file: ' + (e && e.message ? e.message : String(e)))
    }
  }
  reader.onerror = function(e){ alert('Failed to read file') }
  reader.readAsText(file)
}

function makePreview(text, wordCount = 12){
  const words = text.trim().split(/\s+/).filter(Boolean)
  if(words.length <= wordCount) return text
  return words.slice(0, wordCount).join(' ') + '...'
}

// Rating helpers: prompts store rating: { sum, count, average } and userRating
function computeAverage(sum, count){
  if(!count) return 0
  return +(sum / count).toFixed(2)
}

// Render star buttons into a container for a given prompt object
function renderStars(containerEl, prompt){
  containerEl.innerHTML = ''
  containerEl.setAttribute('role', 'radiogroup')
  for(let i=1;i<=5;i++){
    const btn = document.createElement('button')
    btn.className = i <= (prompt.userRating || 0) ? 'star filled' : 'star'
    btn.type = 'button'
    btn.textContent = '★'
    btn.setAttribute('aria-label', `Rate ${i} star${i>1?'s':''}`)
    btn.setAttribute('role','radio')
    btn.setAttribute('aria-checked', String(i === (prompt.userRating || 0)))
    btn.addEventListener('click', ()=>{
      const val = i
      // toggle: clicking same value clears rating
      if((prompt.userRating || 0) === val) setPromptRating(prompt.id, 0)
      else setPromptRating(prompt.id, val)
    })
    btn.addEventListener('keydown', (e)=>{
      if(e.key === 'Enter' || e.key === ' ') { e.preventDefault(); btn.click(); }
      if(e.key === 'ArrowLeft' && i>1){ const prev = btn.previousElementSibling; prev && prev.focus(); }
      if(e.key === 'ArrowRight' && btn.nextElementSibling){ const next = btn.nextElementSibling; next && next.focus(); }
    })
    btn.addEventListener('mouseover', ()=>{
      // preview fill
      Array.from(containerEl.children).forEach((c, idx)=>{
        c.classList.toggle('filled', idx < i)
      })
    })
    btn.addEventListener('mouseout', ()=>{
      // restore actual userRating
      Array.from(containerEl.children).forEach((c, idx)=>{
        c.classList.toggle('filled', idx < (prompt.userRating || 0))
      })
    })
    containerEl.appendChild(btn)
  }
}

// Set or clear a user's rating for a prompt and persist changes
function setPromptRating(promptId, ratingValue){
  const list = loadPrompts()
  const idx = list.findIndex(p => p.id === promptId)
  if(idx === -1) return
  const prompt = list[idx]
  prompt.rating = prompt.rating || { sum:0, count:0, average:0 }
  const prev = prompt.userRating || 0
  if(ratingValue === 0){
    // clear rating
    if(prev > 0){
      prompt.rating.sum = Math.max(0, (prompt.rating.sum || 0) - prev)
      prompt.rating.count = Math.max(0, (prompt.rating.count || 0) - 1)
      prompt.userRating = 0
    }
  } else {
    if(prev === 0){
      // new rating
      prompt.rating.sum = (prompt.rating.sum || 0) + ratingValue
      prompt.rating.count = (prompt.rating.count || 0) + 1
      prompt.userRating = ratingValue
    } else {
      // update existing
      prompt.rating.sum = (prompt.rating.sum || 0) - prev + ratingValue
      prompt.userRating = ratingValue
    }
  }
  prompt.rating.average = computeAverage(prompt.rating.sum, prompt.rating.count)
  savePrompts(list)
  render()
}


function render(){
  const container = document.getElementById('prompts')
  container.innerHTML = ''
  const list = loadPrompts()
  if(list.length === 0){
    const empty = document.createElement('div')
    empty.className = 'prompt-card'
    empty.textContent = 'No prompts saved yet.'
    container.appendChild(empty)
    return
  }

  // Sort by createdAt descending (newest first). Fallbacks handled for legacy items.
  const sorted = list.slice().sort((a,b)=>{
    const aDate = (a.metadata && a.metadata.createdAt) || a.createdAt || 0
    const bDate = (b.metadata && b.metadata.createdAt) || b.createdAt || 0
    return Date.parse(bDate) - Date.parse(aDate)
  })

  sorted.forEach(item => {
    const card = document.createElement('article')
    card.className = 'prompt-card'

    const meta = document.createElement('div')
    meta.className = 'prompt-meta'
    const h = document.createElement('h3')
    h.textContent = item.title || '(no title)'
    const p = document.createElement('p')
    p.className = 'preview'
    p.textContent = makePreview(item.content || '', 14)
    meta.appendChild(h)
    meta.appendChild(p)

    // Metadata display
    if(item.metadata){
      const row = document.createElement('div')
      row.className = 'meta-row'

      const modelItem = document.createElement('div')
      modelItem.className = 'meta-item'
      modelItem.textContent = `Model: ${item.metadata.model}`
      row.appendChild(modelItem)

      const createdItem = document.createElement('div')
      createdItem.className = 'meta-item'
      const ca = new Date(item.metadata.createdAt)
      createdItem.textContent = `Created: ${isNaN(ca) ? item.metadata.createdAt : ca.toLocaleString()}`
      row.appendChild(createdItem)

      const updatedItem = document.createElement('div')
      updatedItem.className = 'meta-item'
      const ua = new Date(item.metadata.updatedAt)
      updatedItem.textContent = `Updated: ${isNaN(ua) ? item.metadata.updatedAt : ua.toLocaleString()}`
      row.appendChild(updatedItem)

      const te = item.metadata.tokenEstimate || { min: 0, max: 0, confidence: 'low' }
      const tokenItem = document.createElement('div')
      tokenItem.className = 'meta-item'
      const badge = document.createElement('span')
      badge.className = 'confidence-badge ' + (te.confidence === 'high' ? 'confidence-high' : te.confidence === 'medium' ? 'confidence-medium' : 'confidence-low')
      badge.textContent = te.confidence.toUpperCase()
      tokenItem.textContent = `Tokens ${te.min}–${te.max} `
      tokenItem.appendChild(badge)
      row.appendChild(tokenItem)

      meta.appendChild(row)
    }

    const actions = document.createElement('div')
    actions.className = 'card-actions'
    const del = document.createElement('button')
    del.className = 'delete'
    del.textContent = 'Delete'
    del.setAttribute('aria-label', `Delete prompt ${item.title}`)
    del.addEventListener('click', ()=>{ deletePrompt(item.id) })
    actions.appendChild(del)

    // Rating UI (placed under preview)
    const ratingWrap = document.createElement('div')
    ratingWrap.className = 'rating'
    const starsEl = document.createElement('div')
    starsEl.className = 'stars'
    ratingWrap.appendChild(starsEl)

    // Meta text for average and count
    const ratingMeta = document.createElement('div')
    ratingMeta.className = 'rating-meta'
    ratingMeta.textContent = `${(item.rating && item.rating.average) || 0} (${(item.rating && item.rating.count) || 0})`
    ratingWrap.appendChild(ratingMeta)

    // Clear button to remove user's rating
    const clearBtn = document.createElement('button')
    clearBtn.className = 'rating-clear'
    clearBtn.textContent = 'Clear'
    clearBtn.title = 'Clear your rating'
    clearBtn.addEventListener('click', ()=>{
      setPromptRating(item.id, 0)
    })
    ratingWrap.appendChild(clearBtn)

    // render star buttons
    renderStars(starsEl, item)

    // place rating under the preview paragraph
    p.appendChild(ratingWrap)

    // Notes UI for this prompt
    const notesWrap = document.createElement('div')
    notesWrap.className = 'notes-wrapper'
    renderNotesForPrompt(item.id, notesWrap)
    meta.appendChild(notesWrap)

    card.appendChild(meta)
    card.appendChild(actions)
    container.appendChild(card)
  })
}

function addPrompt(title, content, modelName, isCode=false){
  const list = loadPrompts()
  const entry = { 
    id: Date.now().toString(36),
    title: title.trim(),
    content: content.trim(),
    rating: { sum: 0, count: 0, average: 0 },
    userRating: 0,
    metadata: null
  }

  try{
    // create initial metadata (trackModel enforces model validation)
    const md = trackModel(modelName || 'unknown', content || '')
    // if content is code, re-estimate tokens accordingly
    if(isCode === true){
      md.tokenEstimate = estimateTokens(content || '', true)
    }
    entry.metadata = md
  }catch(e){
    console.error('Failed to generate metadata', e)
    alert('Failed to generate metadata: ' + (e && e.message ? e.message : String(e)))
  }

  list.push(entry)
  savePrompts(list)
  render()
}

function deletePrompt(id){
  let list = loadPrompts()
  list = list.filter(p => p.id !== id)
  savePrompts(list)
  render()
}

document.addEventListener('DOMContentLoaded', ()=>{
  const form = document.getElementById('prompt-form')
  const title = document.getElementById('title')
  const content = document.getElementById('content')
  const model = document.getElementById('model')
  const isCode = document.getElementById('isCode')

  form.addEventListener('submit', (e)=>{
    e.preventDefault()
    const t = title.value
    const c = content.value
    const m = model.value
    const codeFlag = Boolean(isCode.checked)
    if(!t.trim() && !c.trim()) return
    addPrompt(t,c,m,codeFlag)
    form.reset()
    title.focus()
  })

  // wire export / import UI
  const exportBtn = document.getElementById('export-btn')
  const importBtn = document.getElementById('import-btn')
  const importFile = document.getElementById('import-file')
  if(exportBtn) exportBtn.addEventListener('click', (e)=>{ e.preventDefault(); exportPromptsToFile() })
  if(importBtn && importFile) importBtn.addEventListener('click', (e)=>{ e.preventDefault(); importFile.value = ''; importFile.click() })
  if(importFile) importFile.addEventListener('change', (ev)=>{ const f = ev.target.files && ev.target.files[0]; if(f) handleImportFile(f); })

  render()
})
