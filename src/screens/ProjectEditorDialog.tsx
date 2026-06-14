import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Project } from '@/mock/data'

// Edit a project's name + target URL. Fields seed from the project each time the
// dialog opens; name is required. Submit hands back trimmed fields to the caller.
export function ProjectEditorDialog({
  open,
  onOpenChange,
  project,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  project: Project | null
  onSubmit: (fields: { name: string; targetUrl: string }) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit project</DialogTitle>
          <DialogDescription>Update the name or where BlackBox should run.</DialogDescription>
        </DialogHeader>

        {/* Remount the form (via key) whenever the target project changes or the
            dialog reopens, so its state re-seeds from props on mount — no
            set-state-in-effect needed. */}
        {open && project && (
          <EditorForm
            key={project.id}
            project={project}
            onSubmit={onSubmit}
            onCancel={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function EditorForm({
  project,
  onSubmit,
  onCancel,
}: {
  project: Project
  onSubmit: (fields: { name: string; targetUrl: string }) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(project.name)
  const [url, setUrl] = useState(project.targetUrl)

  const canSave = name.trim().length > 0

  function submit() {
    if (!canSave) return
    onSubmit({ name: name.trim(), targetUrl: url.trim() })
    onCancel()
  }

  return (
    <>
      <form
        className="grid gap-4 py-1"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="edit-proj-name">Project name</Label>
          <Input
            id="edit-proj-name"
            placeholder="e.g. Checkout revamp"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="edit-proj-url">Target URL</Label>
          <Input
            id="edit-proj-url"
            placeholder="https://…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>

        {/* submit lives in the form so Enter works; hidden so layout uses DialogFooter */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden disabled={!canSave} />
      </form>

      <DialogFooter>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={!canSave}>
          Save changes
        </Button>
      </DialogFooter>
    </>
  )
}
