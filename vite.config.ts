import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  base: '/buzzer',
  plugins: [react()],
  build : {
    outDir : 'dist/buzzer',
  },
})
