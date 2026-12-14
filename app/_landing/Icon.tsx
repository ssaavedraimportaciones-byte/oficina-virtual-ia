import {
  Briefcase,
  CalendarCheck,
  Banknote,
  CalendarClock,
  Camera,
  Cloud,
  CreditCard,
  Dumbbell,
  FileSpreadsheet,
  Home,
  Hourglass,
  Mail,
  MessageCircle,
  Mic,
  Moon,
  Package,
  RefreshCw,
  Phone,
  Puzzle,
  Receipt,
  Scale,
  Scissors,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Store,
  Stethoscope,
  Tag,
  Truck,
  Utensils,
  UtensilsCrossed,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'

/**
 * Íconos de línea para la interfaz del landing (rubros, causas, integraciones,
 * contacto). Reemplazan a los emojis, que se veían distintos en cada sistema
 * y le daban un aire de plantilla. Los emojis dentro de los chats se quedan:
 * ahí son parte de la conversación.
 */
const ICONS: Record<string, LucideIcon> = {
  // rubros
  unas: Sparkles,
  odontologia: Stethoscope,
  taller: Wrench,
  peluqueria: Scissors,
  inmobiliaria: Home,
  gastronomia: Utensils,
  gimnasio: Dumbbell,
  'estudio-juridico': Scale,
  ecommerce: ShoppingBag,
  otro: Briefcase,
  food: Truck,
  // bots de demostración
  glam: Sparkles,
  altura: UtensilsCrossed,
  pancho: Truck,
  // por qué se van los clientes
  tarde: Hourglass,
  cerrado: Moon,
  agente: Zap,
  // integraciones
  'WhatsApp Business': MessageCircle,
  Instagram: Camera,
  'Notas de voz': Mic,
  WooCommerce: Puzzle,
  Jumpseller: ShoppingCart,
  Shopify: Store,
  Tiendanube: Cloud,
  Bsale: Package,
  'Google Calendar': CalendarClock,
  'Google Sheets': FileSpreadsheet,
  'Seguimiento automático': RefreshCw,
  'Khipu y Flow': Banknote,
  'Shipit y Envíame': Truck,
  'Medilink y Reservo': CalendarCheck,
  AgendaPro: CalendarCheck,
  'Informe mensual': FileSpreadsheet,
  'Mercado Libre': Tag,
  'Tablero de ventas': Sparkles,
  'Campañas': Mail,
  Khipu: Banknote,
  'Editar con IA': Sparkles,
  'Reservas de mesa': CalendarCheck,
  'Carta en foto, PDF o Excel': FileSpreadsheet,
  'Mercado Pago': CreditCard,
  Comprobantes: Receipt,
  // contacto
  whatsapp: MessageCircle,
  telefono: Phone,
  correo: Mail,
}

export default function Icon({ name, size = 18, className }: { name: string; size?: number; className?: string }) {
  const Glyph = ICONS[name] ?? Sparkles
  return <Glyph aria-hidden="true" focusable="false" size={size} strokeWidth={1.6} className={className} />
}
