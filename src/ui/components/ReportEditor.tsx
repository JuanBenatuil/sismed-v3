import { Extension, type Editor } from '@tiptap/core'
import { CharacterCount } from '@tiptap/extensions'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useRef } from 'react'
import { MAX_INDENT, parseReport, plainText, serializeReport } from '../../domain/reportDoc'
import { blocksToDoc, docToBlocks } from '../reportEditorDoc'
import { Icon } from './Icon'

/**
 * Sangría de párrafos y subtítulos (0 a 4 niveles). Tab / Mayús+Tab la cambian; dentro de una
 * lista, en cambio, meten o sacan el ítem de nivel.
 */
const Indent = Extension.create({
  name: 'indent',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: () => 0,
            renderHTML: (attrs) =>
              attrs.indent
                ? { 'data-indent': String(attrs.indent), style: `margin-left: ${attrs.indent * 2}em` }
                : {},
          },
        },
      },
    ]
  },
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => changeIndent(editor, 1),
      'Shift-Tab': ({ editor }) => changeIndent(editor, -1),
    }
  },
})

function changeIndent(editor: Editor, delta: 1 | -1): boolean {
  if (editor.isActive('listItem')) {
    return delta > 0
      ? editor.chain().focus().sinkListItem('listItem').run() || true
      : editor.chain().focus().liftListItem('listItem').run() || true
  }
  if (!editor.isActive('paragraph')) return true
  const current = Number(editor.getAttributes('paragraph').indent) || 0
  const next = Math.max(0, Math.min(MAX_INDENT, current + delta))
  editor.chain().focus().updateAttributes('paragraph', { indent: next }).run()
  return true
}

const toDoc = (text: string) => blocksToDoc(parseReport(text))
const toText = (editor: Editor) => serializeReport(docToBlocks(editor.getJSON()))

/**
 * Editor del informe con formato (#68): subtítulo, negrita, cursiva, subrayado, listas y sangría.
 * Recibe y entrega el texto del informe (ADR 0014); no usa HTML guardado.
 */
export function ReportEditor({
  id,
  label,
  value,
  onChange,
  onBlur,
  maxChars,
  minimal = false,
}: {
  id: string
  label: string
  value: string
  onChange: (text: string) => void
  onBlur?: () => void
  /** Máximo de caracteres visibles (sin contar el formato). */
  maxChars: number
  /** Para Ajustes: sin el pie con el contador. */
  minimal?: boolean
}) {
  const last = useRef(value)
  const handlers = useRef({ onChange, onBlur })
  useEffect(() => {
    handlers.current = { onChange, onBlur }
  })

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2] },
        blockquote: false,
        code: false,
        codeBlock: false,
        hardBreak: false,
        horizontalRule: false,
        strike: false,
        link: false,
      }),
      Indent,
      CharacterCount.configure({ limit: maxChars }),
    ],
    content: toDoc(value),
    editorProps: {
      attributes: {
        id,
        class: 'editor__text rich',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': label,
        spellcheck: 'true',
      },
    },
    onUpdate: ({ editor }) => {
      const text = toText(editor)
      if (text === last.current) return
      last.current = text
      handlers.current.onChange(text)
    },
    onBlur: () => handlers.current.onBlur?.(),
  })

  // Un cambio desde afuera (por ejemplo, al aplicar una plantilla) reemplaza el contenido.
  useEffect(() => {
    if (!editor || value === last.current) return
    last.current = value
    editor.commands.setContent(toDoc(value), { emitUpdate: false })
  }, [editor, value])

  const state = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive('bold'),
            italic: e.isActive('italic'),
            underline: e.isActive('underline'),
            heading: e.isActive('heading'),
            bullet: e.isActive('bulletList'),
            ordered: e.isActive('orderedList'),
            chars: plainText(docToBlocks(e.getJSON())).replace(/\n/g, '').length,
          }
        : undefined,
  })

  const run = (fn: (e: Editor) => void) => () => {
    if (editor) fn(editor)
  }
  const tool = (
    name: string,
    active: boolean | undefined,
    onClick: () => void,
    children: React.ReactNode,
    shortcut?: string,
  ) => (
    <button
      type="button"
      className="rich__tool"
      aria-label={name}
      title={shortcut ? `${name} (${shortcut})` : name}
      aria-pressed={active ?? false}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  )

  return (
    <div className="rich__wrap">
      <div className="rich__bar" role="toolbar" aria-label="Formato del texto">
        {tool(
          'Subtítulo',
          state?.heading,
          run((e) => e.chain().focus().toggleHeading({ level: 2 }).run()),
          <span className="rich__word">Subtítulo</span>,
        )}
        <span className="rich__sep" />
        {tool(
          'Negrita',
          state?.bold,
          run((e) => e.chain().focus().toggleBold().run()),
          <b>N</b>,
          'Ctrl+B',
        )}
        {tool(
          'Cursiva',
          state?.italic,
          run((e) => e.chain().focus().toggleItalic().run()),
          <i>K</i>,
          'Ctrl+I',
        )}
        {tool(
          'Subrayado',
          state?.underline,
          run((e) => e.chain().focus().toggleUnderline().run()),
          <u>S</u>,
          'Ctrl+U',
        )}
        <span className="rich__sep" />
        {tool(
          'Lista con viñetas',
          state?.bullet,
          run((e) => e.chain().focus().toggleBulletList().run()),
          <Icon name="listBullet" />,
        )}
        {tool(
          'Lista numerada',
          state?.ordered,
          run((e) => e.chain().focus().toggleOrderedList().run()),
          <Icon name="listNumber" />,
        )}
        <span className="rich__sep" />
        {tool(
          'Disminuir sangría',
          false,
          run((e) => changeIndent(e, -1)),
          <Icon name="outdent" />,
          'Mayús+Tab',
        )}
        {tool(
          'Aumentar sangría',
          false,
          run((e) => changeIndent(e, 1)),
          <Icon name="indent" />,
          'Tab',
        )}
      </div>
      <EditorContent editor={editor} className="rich__area" />
      {!minimal && (
        <div className="editor__foot muted small">
          {(state?.chars ?? 0).toLocaleString('es-CL')} / {maxChars.toLocaleString('es-CL')} caracteres
        </div>
      )}
    </div>
  )
}
