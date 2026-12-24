import { Node, type Editor } from '@tiptap/core'
import { CharacterCount } from '@tiptap/extensions'
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef } from 'react'
import { MAIL_FIELDS, mailParts, type MailKey } from '../../domain/mail'

const labelOf = (key: string) => MAIL_FIELDS.find((f) => f.key === key)?.label ?? key

/** Un dato automático dentro del texto: una ficha que se agrega y se borra entera (#120). */
const Field = Node.create({
  name: 'field',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes() {
    return {
      key: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-field'),
        renderHTML: (attrs) => ({ 'data-field': attrs.key }),
      },
    }
  },
  parseHTML: () => [{ tag: 'span[data-field]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'span',
    { ...HTMLAttributes, class: 'mail-field' },
    labelOf(node.attrs.key),
  ],
  renderText: ({ node }) => `{${node.attrs.key}}`,
})

/** Documento de una sola línea, para el asunto: lo pegado en varias se junta. */
const OneLine = Node.create({ name: 'doc', topNode: true, content: 'paragraph' })

const toDoc = (text: string): JSONContent => ({
  type: 'doc',
  content: text.split('\n').map((line) => ({
    type: 'paragraph',
    content: mailParts(line).map((p) =>
      'text' in p ? { type: 'text', text: p.text } : { type: 'field', attrs: { key: p.field.key } },
    ),
  })),
})

const toText = (editor: Editor) =>
  (editor.getJSON().content ?? [])
    .map((p) =>
      ((p.content ?? []) as JSONContent[])
        .map((n) => (n.type === 'field' ? `{${n.attrs?.key}}` : (n.text ?? '')))
        .join(''),
    )
    .join('\n')

export type InsertField = (key: MailKey) => void

/** Texto del correo con datos automáticos (ADR 0017). Recibe y entrega el texto con `{clave}`. */
export function MailTextEditor({
  id,
  label,
  value,
  maxChars,
  oneLine = false,
  invalid,
  onChange,
  onFocus,
}: {
  id: string
  label: string
  value: string
  maxChars: number
  oneLine?: boolean
  invalid?: boolean
  onChange: (text: string) => void
  /** Entrega cómo agregar un dato donde está el cursor de este campo. */
  onFocus: (insert: InsertField) => void
}) {
  const last = useRef(value)
  const handlers = useRef({ onChange, onFocus })
  useEffect(() => {
    handlers.current = { onChange, onFocus }
  })
  const attributes = {
    id,
    class: oneLine ? 'mail-edit mail-edit--line' : 'mail-edit',
    role: 'textbox',
    'aria-multiline': String(!oneLine),
    'aria-label': label,
    spellcheck: 'true',
    ...(invalid ? { 'aria-invalid': 'true' } : {}),
  }
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        ...(oneLine ? { document: false } : {}),
        heading: false,
        blockquote: false,
        bold: false,
        bulletList: false,
        code: false,
        codeBlock: false,
        hardBreak: false,
        horizontalRule: false,
        italic: false,
        link: false,
        listItem: false,
        listKeymap: false,
        orderedList: false,
        strike: false,
        trailingNode: false,
        underline: false,
      }),
      ...(oneLine ? [OneLine] : []),
      Field,
      CharacterCount.configure({ limit: maxChars }),
    ],
    content: toDoc(value),
    editorProps: { attributes },
    onUpdate: ({ editor }) => {
      const text = toText(editor)
      if (text === last.current) return
      last.current = text
      handlers.current.onChange(text)
    },
    onFocus: ({ editor }) =>
      handlers.current.onFocus((key) =>
        editor.chain().focus().insertContent({ type: 'field', attrs: { key } }).run(),
      ),
  })

  useEffect(() => {
    editor?.setOptions({ editorProps: { attributes } })
    // Solo cambia con el error.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, invalid])

  // Un cambio desde afuera ("Volver al original") reemplaza el contenido; Ctrl+Z lo recupera.
  useEffect(() => {
    if (!editor || value === last.current) return
    last.current = value
    editor.commands.setContent(toDoc(value), { emitUpdate: false })
  }, [editor, value])

  return <EditorContent editor={editor} className="mail-edit__box" />
}
