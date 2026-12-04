import React from 'react'
import { createRoot } from 'react-dom/client'
import PublicLegacyRoot from './components/PublicLegacyRoot'

const container = document.getElementById('root')
if (container) {
  const root = createRoot(container)
  root.render(<PublicLegacyRoot />)
}
