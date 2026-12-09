import '@fontsource/alfa-slab-one/400.css'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import './styles.css'
import { MotionConfig } from 'framer-motion'
import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { unlockAudio } from './audio.ts'
import { resumeSeat } from './online.ts'
import { useStore } from './store.ts'
import { Lobby, Modes, Online, Room, Title } from './ui/Menus.tsx'
import { TableScreen } from './ui/Table.tsx'

const SCREENS = { title: Title, modes: Modes, lobby: Lobby, online: Online, room: Room }

function App() {
  const screen = useStore((s) => s.screen)
  const snap = useStore((s) => s.snap)
  useEffect(() => {
    addEventListener('pointerdown', unlockAudio)
    void resumeSeat()
    return () => removeEventListener('pointerdown', unlockAudio)
  }, [])
  if (screen === 'table') return snap && <TableScreen snap={snap} />
  const Screen = SCREENS[screen]
  return <Screen />
}

createRoot(document.getElementById('root')!).render(<MotionConfig reducedMotion="user"><App /></MotionConfig>)
