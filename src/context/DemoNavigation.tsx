'use client'

import { createContext, useContext, type ReactNode } from 'react'

type DemoMode = 'public' | 'password' | null
const Context = createContext<DemoMode>(null)
export function DemoNavigation({ value, children }: { value: DemoMode; children: ReactNode }) {
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export const useDemoNavigation = () => useContext(Context)
