// Collects the files to hand out into release/: the single-file app and the launcher.
import { copyFileSync, mkdirSync } from 'node:fs'

mkdirSync('release', { recursive: true })
copyFileSync('dist-portable/index.html', 'release/InkWord.html')
copyFileSync('scripts/Start-InkWord.bat', 'release/Start-InkWord.bat')
console.log('release/ ready: InkWord.html, Start-InkWord.bat')
