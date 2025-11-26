// metadata.js
// Pure JavaScript metadata tracking for prompt library

function isoNow(){
  return new Date().toISOString()
}

function validateIsoString(s){
  if(typeof s !== 'string') return false
  const d = Date.parse(s)
  return !isNaN(d)
}

export function estimateTokens(text, isCode = false){
  if(typeof text !== 'string') throw new Error('estimateTokens: text must be a string')
  const trimmed = text.trim()
  const wordCount = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0
  const charCount = trimmed.length

  let min = 0.75 * wordCount
  let max = 0.25 * charCount
  if(isCode){ min *= 1.3; max *= 1.3 }

  // round to integers
  min = Math.max(0, Math.round(min))
  max = Math.max(0, Math.round(max))

  const compare = Math.max(min, max)
  let confidence = 'low'
  if(compare < 1000) confidence = 'high'
  else if(compare <= 5000) confidence = 'medium'

  return { min, max, confidence }
}

export function trackModel(modelName, content){
  if(typeof modelName !== 'string' || !modelName.trim()) throw new Error('trackModel: modelName must be a non-empty string')
  if(modelName.length > 100) throw new Error('trackModel: modelName must be at most 100 characters')
  if(typeof content !== 'string') throw new Error('trackModel: content must be a string')

  const createdAt = isoNow()
  const tokenEstimate = estimateTokens(content, false)

  const metadata = {
    model: modelName.trim(),
    createdAt,
    updatedAt: createdAt,
    tokenEstimate
  }

  // final validation
  if(!validateIsoString(metadata.createdAt)) throw new Error('trackModel: createdAt is not a valid ISO 8601 string')

  return metadata
}

export function updateTimestamps(metadata){
  if(!metadata || typeof metadata !== 'object') throw new Error('updateTimestamps: metadata must be an object')
  if(typeof metadata.createdAt !== 'string' || !validateIsoString(metadata.createdAt)) throw new Error('updateTimestamps: metadata.createdAt must be a valid ISO 8601 string')

  const newUpdatedAt = isoNow()
  if(Date.parse(newUpdatedAt) < Date.parse(metadata.createdAt)) throw new Error('updateTimestamps: updatedAt cannot be earlier than createdAt')

  metadata.updatedAt = newUpdatedAt

  if(!validateIsoString(metadata.updatedAt)) throw new Error('updateTimestamps: updatedAt is not a valid ISO 8601 string')

  return metadata
}
