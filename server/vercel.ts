// Entrada da função na Vercel. Só a demo roda lá: o banco fica na memória e recomeça quando a função dorme.
// ponytail: cada cópia da função tem seu próprio banco; para uso real, trocar por um banco externo.
import express from 'express'
import { api } from './api.ts'
import { semear, transacao } from './db.ts'

transacao(semear)
export default express().use('/api', api)
