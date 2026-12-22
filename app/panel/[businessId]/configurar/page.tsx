'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import type { PublicBusiness } from '@/lib/publicBusiness'
import { getIndustryTemplate } from '@/lib/industries'
import AgentConfigForm, { Field, type ConfigFormState } from '../../AgentConfigForm'
import LogoUploader from './LogoUploader'
import StepIntro from '../StepIntro'

export default function ConfigurarPage() {
  const params = useParams<{ businessId: string }>()
  const router = useRouter()
  const [form, setForm] = useState<ConfigFormState | null>(null)
  const [templateId, setTemplateId] = useState('otro')
  const [logoVersion, setLogoVersion] = useState<number | null>(null)
  const [alertPhone, setAlertPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    fetch(`/api/businesses/${params.businessId}`)
      .then((res) => res.json())
      .then((data: { business?: PublicBusiness }) => {
        if (data.business) {
          const { configuredAt: _configuredAt, ...rest } = data.business.config
          setForm(rest)
          setTemplateId(data.business.templateId)
          setLogoVersion(data.business.logoVersion)
          setAlertPhone(data.business.alertPhone ? `+${data.business.alertPhone}` : '')
        }
      })
  }, [params.businessId])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form) return

    setSaving(true)
    setError(null)
    setSaved(false)

    const res = await fetch(`/api/businesses/${params.businessId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, alertPhone }),
    })

    setSaving(false)

    if (!res.ok) {
      const data = await res.json().catch(() => null)
      setError(typeof data?.error === 'string' ? data.error : 'Revisa que todos los campos estén completos.')
      return
    }

    setSaved(true)
    router.refresh()
  }

  if (!form) {
    return <div className="px-8 py-12 text-gray-500">Cargando…</div>
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-8 sm:py-12">
      <StepIntro
        businessId={params.businessId}
        step="perfil"
        why="Aquí le dices a tu agente quién es: su nombre, cómo habla y qué tiene que lograr con cada cliente. Escríbelo como se lo explicarías a una persona nueva en tu equipo."
        next={{ href: `/panel/${params.businessId}/conocimiento`, label: 'Enseñarle lo que tiene que saber' }}
      />
      <h1 className="text-2xl font-bold text-white">Quién es tu agente y cómo habla</h1>
      <p className="mt-2 text-sm text-gray-400">
        Esto define cómo habla y qué busca lograr. Los datos concretos (precios, catálogo, tu
        sitio web) se cargan aparte en{' '}
        <Link
          href={`/panel/${params.businessId}/conocimiento`}
          className="text-amber-400 hover:underline"
        >
          Lo que sabe
        </Link>
        .
      </p>

      <div className="mt-10">
        <LogoUploader
          businessId={params.businessId}
          emoji={getIndustryTemplate(templateId)?.emoji ?? '✨'}
          logoVersion={logoVersion}
          onChange={setLogoVersion}
        />
      </div>

      <form onSubmit={handleSubmit} className="mt-6 flex flex-col gap-6">
        <AgentConfigForm form={form} onChange={setForm} />

        <Field
          label="Celular para avisarte (opcional)"
          hint="Cuando un cliente necesite a una persona, te avisamos por WhatsApp además del correo."
        >
          <input
            type="tel"
            autoComplete="tel"
            maxLength={25}
            value={alertPhone}
            onChange={(e) => setAlertPhone(e.target.value)}
            placeholder="+56 9 1234 5678"
            className="input"
          />
        </Field>
        <p className="-mt-4 text-xs text-gray-500">
          Para que siempre te llegue, elige la plantilla de aviso a tu vendedor en{' '}
          <Link href={`/panel/${params.businessId}/seguimiento`} className="text-amber-400 hover:underline">
            Seguimiento
          </Link>
          .
        </p>

        {error && <p className="text-sm text-danger">{error}</p>}
        {saved && <p className="text-sm text-success">Guardado.</p>}

        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-amber-500 px-6 py-3 font-medium text-gray-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>
      </form>
    </div>
  )
}
