'use client'

import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import type { PublicBusiness } from '@/lib/publicBusiness'
import ChannelConnect from './ChannelConnect'
import CopyField from './CopyField'
import StepIntro from '../StepIntro'
import { INSTAGRAM_OFFERED } from '@/lib/newBusiness'
import { COMPANY_SALES_WHATSAPP } from '@/lib/legal'

const WHATSAPP_HELP = 'https://developers.facebook.com/docs/whatsapp/cloud-api/get-started'
const INSTAGRAM_HELP = 'https://developers.facebook.com/docs/messenger-platform/instagram'

export default function ConexionesPage() {
  const params = useParams<{ businessId: string }>()
  const businessId = params.businessId

  const [business, setBusiness] = useState<PublicBusiness | null>(null)
  const [appUrl, setAppUrl] = useState('')

  const load = useCallback(async () => {
    const res = await fetch(`/api/businesses/${businessId}`)
    if (res.ok) setBusiness((await res.json()).business)
  }, [businessId])

  useEffect(() => {
    setAppUrl(window.location.origin)
    load()
  }, [load])

  if (!business) {
    return <div className="px-8 py-12 text-gray-500">Cargando…</div>
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-8 sm:py-12">
      <StepIntro
        businessId={businessId}
        step="canal"
        why="Último paso: conecta tu WhatsApp y tu agente empieza a atender a tus clientes reales. ¿Prefieres no hacerlo tú? Con la puesta en marcha lo dejamos conectado y verificado ante Meta."
      />
      <h1 className="text-2xl font-bold text-white">Dónde atiende tu agente</h1>
      <p className="mt-2 text-sm text-gray-400">
        Dos pasos: pega el token de tu WhatsApp acá abajo (trae la guía de cómo conseguirlo)
        y después pega las URLs de webhook en Meta. Se valida contra Meta antes de guardar, así no
        te enteras de que algo estaba mal recién cuando te escribe un cliente.
      </p>

      <div className="mt-8 flex flex-col gap-4">
        <ChannelConnect
          businessId={businessId}
          channel="whatsapp"
          title="WhatsApp Business"
          connected={business.channels.whatsapp.connected}
          accountId={business.channels.whatsapp.accountId}
          helpUrl={WHATSAPP_HELP}
          onChanged={load}
        />

        {(INSTAGRAM_OFFERED || business.channels.instagram.connected) && (
        <ChannelConnect
          businessId={businessId}
          channel="instagram"
          title="Instagram"
          connected={business.channels.instagram.connected}
          accountId={business.channels.instagram.accountId}
          helpUrl={INSTAGRAM_HELP}
          onChanged={load}
        />
        )}
      </div>

      <section className="mt-8 rounded-lg border border-gray-800 p-6">
        <h2 className="font-medium text-white">Webhooks en Meta</h2>
        <p className="mt-1 text-xs text-gray-500">
          Esto es lo último que falta para que los mensajes lleguen de verdad. En tu app de Meta:{' '}
          <span className="text-gray-300">WhatsApp → Configuración → Webhooks</span> → &ldquo;Editar&rdquo;
          → pega la URL y el verify token de abajo → suscríbete al campo{' '}
          <span className="text-gray-300">messages</span>. Son las mismas URLs para todos tus
          negocios: el sistema reconoce solo a cuál corresponde cada mensaje.
        </p>
        <div className="mt-4 flex flex-col gap-4">
          <CopyField label="URL de webhook — WhatsApp" value={`${appUrl}/api/webhooks/whatsapp`} />
          {(INSTAGRAM_OFFERED || business.channels.instagram.connected) && (
            <CopyField label="URL de webhook — Instagram" value={`${appUrl}/api/webhooks/instagram`} />
          )}
        </div>
        <p className="mt-4 text-xs text-gray-500">
          El token de verificación (verify token) te lo entrega el equipo de ZeroVisto: por seguridad no se muestra
          aquí.{' '}
          <a
            href={`https://wa.me/${COMPANY_SALES_WHATSAPP.replace(/\D/g, '')}?text=${encodeURIComponent('Hola, necesito el token de verificación del webhook para conectar mi WhatsApp.')}`}
            target="_blank"
            rel="noreferrer"
            className="text-amber-400 hover:underline"
          >
            Pídelo por WhatsApp
          </a>
          .
        </p>
      </section>

      <p className="mt-8 text-xs text-gray-600">
        Los tokens de Meta se guardan cifrados (AES-256) en la base de datos y nunca se muestran de
        vuelta en el panel.
      </p>
    </div>
  )
}
