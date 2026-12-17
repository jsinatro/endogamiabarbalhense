#!/usr/bin/env python3
"""Atualizador local do Endogamia: GEDCOM privado, Markdown e fotos.
Execute na raiz de uma cópia Git do repositório oficial.
O GEDCOM bruto nunca é copiado ao repositório.
"""
import json
import re
import subprocess
import unicodedata
from pathlib import Path
from tempfile import TemporaryDirectory
from gerar_catalogo import build, PublicIdentityError, records, shared_notes, note_value, ROOT_FS, FS_ID, ATLAS_ID
from gerar_seo import changes as seo_changes, apply as seo_apply
from validar_publicacao import PublicationIntegrityError
from editor_blog import open_editor

BASE=Path(__file__).resolve().parent
DATA=BASE/'data/catalogo-publico.json'
BIO=BASE/'biografias.md'
GALLERY=BASE/'galeria'
INDEX=GALLERY/'indice.json'
HEADER=re.compile(r'^##[ \t]+ID:[ \t]*(\S+)[ \t]*$',re.M|re.I)

def read_json(path,default):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else default

def upsert_bio(text,ident,body):
    body=body.strip()
    if HEADER.search(body):
        raise ValueError('A biografia não pode conter outro título ## ID:. Use ### nos subtítulos.')
    headings=list(HEADER.finditer(text))
    for i,m in enumerate(headings):
        if m[1]==ident:
            end=headings[i+1].start() if i+1<len(headings) else len(text)
            return text[:m.start()]+f'## ID: {ident}\n\n{body}\n\n'+text[end:]
    return text.rstrip()+f'\n\n## ID: {ident}\n\n{body}\n'

def get_bio(text,ident):
    headings=list(HEADER.finditer(text))
    for i,m in enumerate(headings):
        if m[1]==ident:
            end=headings[i+1].start() if i+1<len(headings) else len(text)
            return text[m.end():end].strip()
    return ''

def slug(text):
    s=unicodedata.normalize('NFKD',text).encode('ascii','ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+','-',s).strip('-')[:72] or 'foto'

def git(*args):
    return subprocess.run(['git','-C',str(BASE),*args],check=True,text=True,capture_output=True).stdout.strip()


def verify_repo():
    origin=git('remote','get-url','origin').rstrip('/')
    if not re.fullmatch(r'(?:https://github\.com/|git@github\.com:|ssh://git@github\.com/)jsinatro/endogamiabarbalhense(?:\.git)?',origin,re.I):
        raise ValueError('Use a cópia oficial jsinatro/endogamiabarbalhense.')
    if git('branch','--show-current')!='main':
        raise ValueError('Use a branch main do repositório oficial.')

def sync_repository():
    """Avança apenas a cópia limpa; nunca faz reset, stash ou push forçado."""
    verify_repo()
    if git('status','--porcelain','--untracked-files=all'):
        raise ValueError('Existem alterações locais pendentes. Revise-as antes de sincronizar. Nenhum arquivo foi descartado.')
    git('var','GIT_AUTHOR_IDENT')
    git('fetch','origin','main')
    ahead,behind=map(int,git('rev-list','--left-right','--count','HEAD...origin/main').split())
    if ahead:
        raise ValueError('Existem commits locais não sincronizados. Revise-os antes de atualizar; nenhum envio foi feito.')
    if behind:
        git('merge','--ff-only','origin/main')
    return behind

def catalog_preview(previous,db,bio_text,gallery):
    old=previous.get('individuals',{});new=db.get('individuals',{})
    added=set(new)-set(old);removed=set(old)-set(new)
    def comparable(p):
        return {k:v for k,v in p.items() if k!='gedcomId'}
    modified=sum(comparable(old[i])!=comparable(new[i]) for i in set(old)&set(new))
    def resolve(catalog,ident):
        return catalog.get('legacyIds',{}).get(ident,ident)
    references=set()
    for item in gallery:
        for ident in item.get('ids',[]):
            references.add((str(ident),'Fotografia'))
    for m in HEADER.finditer(bio_text):
        if get_bio(bio_text,m[1]):
            references.add((m[1],'Biografia'))
    orphaned=sorted((ident,kind) for ident,kind in references if resolve(previous,ident) in old and resolve(db,ident) not in new)
    return {'old':len(old),'new':len(new),'added':len(added),'removed':len(removed),'modified':modified,
            'families_old':previous.get('meta',{}).get('totalFamilies',0),'families_new':db.get('meta',{}).get('totalFamilies',0),
            'orphaned':orphaned}

def missing_master_ids(previous, db, source):
    """Previously public identities absent from the private master, including its private records.

    Compare permanent IDs, never names or GEDCOM xrefs. A record still present
    but deliberately protected may leave the public projection; a missing
    identity must be reconciled with the current master before publication.
    """
    old=previous.get('individuals',{})
    removed=set(old)-set(db.get('individuals',{}))
    if not removed:
        return []
    aliases=previous.get('legacyIds',{})
    parsed=records(source)
    notes=shared_notes(parsed)
    present=set()
    for xref,tag,lines in parsed:
        if tag!='INDI':
            continue
        for i,(level,k,v) in enumerate(lines):
            if level!=1:
                continue
            if k=='REFN' and re.fullmatch(r'(?:[0-9]+(?:\.[A-Z0-9]+)*|EXT\.[0-9]+)',v):
                present.add('EB-'+v.replace('.','-'))
            elif k=='_ATLASID' and ATLAS_ID.fullmatch(v):
                present.add(v)
            elif k=='_FSFTID' and FS_ID.fullmatch(v.upper()):
                normalized=v.upper()
                present.add('0' if normalized==ROOT_FS else normalized)
                present.add(normalized)
            elif k in ('NOTE','SNOTE'):
                note=notes.get(v,'') if re.fullmatch(r'@[^@]+@',v) else note_value(lines,i)
                match=re.fullmatch(r'FamilySearch ID:\s*([A-Z0-9]+-[A-Z0-9]+)',note,re.I)
                if match:
                    fs=match.group(1).upper()
                    present.add('0' if fs==ROOT_FS else fs)
                    present.add(fs)
    represented={aliases.get(v,v) for v in present}
    missing=[]
    for ident in sorted(removed):
        p=old[ident]
        book=p.get('bookId')
        keys={ident,p.get('atlasId'),p.get('familySearchId'),'EB-'+str(book).replace('.','-') if book else None}
        if not(keys & present or ident in represented):
            missing.append(ident)
    return missing

def guard_catalog_references(previous,db,source=None):
    summary=catalog_preview(previous,db,BIO.read_text(encoding='utf-8'),read_json(INDEX,[]))
    if summary['orphaned']:
        rows='\n'.join(f'{ident} — {kind}' for ident,kind in summary['orphaned'])
        raise ValueError('A atualização retiraria pessoas que possuem fotos ou biografias publicadas. Revise os vínculos e a privacidade antes de publicar. Nenhum arquivo foi alterado.\n\n'+rows)
    if summary['removed']:
        if source is None:
            raise ValueError('A atualização retiraria registros. Revise o GEDCOM mestre atualizado no Atlas.')
        missing=missing_master_ids(previous,db,source)
        if missing:
            raise ValueError(f'Publicação bloqueada: {len(missing)} registro(s) do catálogo público não estão identificados neste GEDCOM mestre. Carregue a versão atualizada e revise as diferenças. Nenhum registro foi alterado.')
    return summary

def git_error(exc):
    return (exc.stderr or exc.stdout or str(exc)).strip() if isinstance(exc,subprocess.CalledProcessError) else str(exc)

def write_atomic(path,content):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_name(path.name+'.tmp')
    tmp.write_bytes(content)
    tmp.replace(path)

def prepare(gedcom=None,bio_id=None,bio_text=None,photo=None,photo_id=None,caption='',credit='',group=False,existing=None):
    """Validate all inputs before making public-file changes."""
    previous=read_json(DATA,{})
    source=Path(gedcom).read_text(encoding='utf-8-sig') if gedcom else None
    db=build(source,previous) if gedcom else previous
    people=db.get('individuals',{})
    if not people or '0' not in people: raise ValueError('Catálogo inválido ou sem Capitão Reinaldo.')
    changes={}
    if gedcom:
        summary=guard_catalog_references(previous,db,source)
        if summary['removed']:
            raise ValueError('Retirada de registros exige a atualização exclusiva e a confirmação da árvore pública.')
        changes[DATA]=json.dumps(db,ensure_ascii=False,separators=(',',':')).encode()
    if bio_id is not None:
        if bio_id not in people: raise ValueError('Escolha uma pessoa presente no catálogo público para a biografia.')
        changes[BIO]=upsert_bio(BIO.read_text(encoding='utf-8'),bio_id,bio_text or '').encode()
    gallery=read_json(INDEX,[])
    if photo or existing:
        if photo_id not in people: raise ValueError('Escolha uma pessoa pública para vincular a foto.')
        if photo:
            from PIL import Image,ImageOps
            prefix=f'{photo_id}--{slug(people[photo_id]["name"])}'
            filename=prefix+'.webp';n=2
            while (GALLERY/filename).exists() or any(x['file']==filename for x in gallery):
                filename=f'{prefix}-{n}.webp';n+=1
            from io import BytesIO
            with Image.open(photo) as im:
                im=ImageOps.exif_transpose(im).convert('RGB')
                im.thumbnail((1600,1600))
                buf=BytesIO();im.save(buf,'WEBP',quality=85,method=5)
            changes[GALLERY/filename]=buf.getvalue()
            gallery.append(dict(file=filename,ids=[photo_id],title=people[photo_id]['name'],caption=caption.strip(),credit=credit.strip(),portrait=not group))
        else:
            item=next((x for x in gallery if x['file']==existing),None)
            if item is None or not (GALLERY/existing).is_file(): raise ValueError('Foto não encontrada.')
            item['ids']=list(dict.fromkeys(item.get('ids',[])+[photo_id]))
            if caption.strip():item['caption']=caption.strip()
            if credit.strip():item['credit']=credit.strip()
            if group:item['portrait']=False
        changes[INDEX]=json.dumps(gallery,ensure_ascii=False,indent=2).encode()
    if not changes: raise ValueError('Escolha pelo menos um GEDCOM, uma biografia ou uma foto.')
    # Gere as páginas públicas antes de gravar, usando as alterações em memória.
    seo=seo_changes(db,changes.get(BIO,BIO.read_bytes()).decode("utf-8"),gallery,BASE)
    for path,content in changes.items():write_atomic(path,content)
    seo_apply(seo)
    changes.update(seo)
    return changes,db

def gui():
    import tkinter as tk
    from tkinter import ttk,filedialog,messagebox
    root=tk.Tk();root.title('Endogamia Barbalhense · Atualizar acervo');root.geometry('950x760');root.minsize(760,630)
    main=ttk.Frame(root,padding=18);main.pack(fill='both',expand=True);main.columnconfigure(1,weight=1);main.rowconfigure(6,weight=1)
    ttk.Label(main,text='Atualizar o portal',font=('TkDefaultFont',20,'bold')).grid(row=0,column=0,columnspan=3,sticky='w')
    ttk.Label(main,text='Escolha apenas o que mudou. O GEDCOM mestre permanece no seu computador.').grid(row=1,column=0,columnspan=3,sticky='w',pady=(0,12))
    ged=tk.StringVar();photo=tk.StringVar();bio_choice=tk.StringVar();photo_choice=tk.StringVar();caption=tk.StringVar();credit=tk.StringVar();existing=tk.StringVar();group=tk.BooleanVar();edit_bio=tk.BooleanVar();status=tk.StringVar(value='Carregando catálogo público…')
    current=read_json(DATA,{});choices={};prepared=set();pending_push=False;staged_by_updater=False
    def set_choices(db):
        nonlocal choices,current
        current=db;choices={f"{p['name']} — {p.get('birthYear') or '?'} [{id}]":id for id,p in sorted(db['individuals'].items(),key=lambda kv:kv[1]['name'].casefold())}
        for combo in (cbio,cphoto):combo['values']=list(choices)
        status.set(f"Catálogo: {len(choices)} pessoas públicas · {db.get('meta',{}).get('totalFamilies',0)} famílias")
    def show_identity_report(exc):
        integrity=isinstance(exc,PublicationIntegrityError)
        title='Revisar integridade genealógica' if integrity else 'Revisar identificadores permanentes'
        dialog=tk.Toplevel(root);dialog.title(title);dialog.geometry('820x460');dialog.minsize(540,320);dialog.transient(root)
        body=ttk.Frame(dialog,padding=14);body.pack(fill='both',expand=True)
        ttk.Label(body,text=str(exc),wraplength=740,font=('TkDefaultFont',11,'bold')).pack(anchor='w')
        instruction=('Revise os registros no GEDCOM mestre com o Crivo/Atlas, usando evidência documental. Nenhum registro foi publicado. A lista é privada: não envie ao repositório.' if integrity else 'Abra o GEDCOM mestre no Atlas Publicador para atribuir IDs permanentes. Nenhum registro foi publicado.')
        ttk.Label(body,text=instruction,wraplength=740).pack(anchor='w',pady=(5,10))
        list_frame=ttk.Frame(body);list_frame.pack(fill='both',expand=True)
        scrollbar=ttk.Scrollbar(list_frame);scrollbar.pack(side='right',fill='y')
        detail=tk.Text(list_frame,wrap='word',yscrollcommand=scrollbar.set);detail.pack(side='left',fill='both',expand=True);scrollbar.config(command=detail.yview)
        report=exc.report();detail.insert('1.0',report);detail.config(state='disabled')
        buttons=ttk.Frame(body);buttons.pack(fill='x',pady=(10,0))
        def copy_report():
            root.clipboard_clear();root.clipboard_append(report);copy_btn.config(text='Lista copiada')
        copy_btn=ttk.Button(buttons,text='Copiar lista',command=copy_report);copy_btn.pack(side='left')
        ttk.Button(buttons,text='Fechar',command=dialog.destroy).pack(side='right')
    def choose_ged():
        path=filedialog.askopenfilename(title='Selecionar GEDCOM mestre',filetypes=[('GEDCOM','*.ged *.gedcom'),('Todos','*')])
        if not path:return
        try:
            db=build(Path(path).read_text(encoding='utf-8-sig'),read_json(DATA,{}));ged.set(path);set_choices(db)
        except (PublicIdentityError,PublicationIntegrityError) as e:show_identity_report(e)
        except Exception as e:messagebox.showerror('GEDCOM não aceito',str(e))
    def pick_photo():
        path=filedialog.askopenfilename(title='Selecionar fotografia',filetypes=[('Imagens','*.jpg *.jpeg *.png *.webp *.avif'),('Todos','*')])
        if path:photo.set(path);existing.set('')
    ttk.Label(main,text='1. GEDCOM').grid(row=2,column=0,sticky='w',pady=5);ttk.Entry(main,textvariable=ged,state='readonly').grid(row=2,column=1,sticky='ew',padx=8);ttk.Button(main,text='Escolher GEDCOM',command=choose_ged).grid(row=2,column=2,sticky='ew')
    ttk.Label(main,text='2. Biografia').grid(row=3,column=0,sticky='w',pady=(16,5));ttk.Checkbutton(main,text='Atualizar biografia selecionada',variable=edit_bio).grid(row=3,column=1,columnspan=2,sticky='w',pady=(16,5))
    cbio=ttk.Combobox(main,textvariable=bio_choice);cbio.grid(row=4,column=1,columnspan=2,sticky='ew',padx=(8,0));ttk.Label(main,text='Pessoa (nome ou ID)').grid(row=4,column=0,sticky='w')
    editor=tk.Text(main,height=8,wrap='word',undo=True);editor.grid(row=6,column=0,columnspan=3,sticky='nsew',pady=(6,10))
    def load_bio(event=None):
        ident=choices.get(bio_choice.get())
        if ident:
            editor.delete('1.0','end');editor.insert('1.0',get_bio(BIO.read_text(encoding='utf-8'),ident))
    cbio.bind('<<ComboboxSelected>>',load_bio)
    ttk.Button(main,text='Carregar texto existente',command=load_bio).grid(row=5,column=2,sticky='e')
    ttk.Label(main,text='3. Fotografia').grid(row=7,column=0,sticky='w',pady=5);ttk.Entry(main,textvariable=photo,state='readonly').grid(row=7,column=1,sticky='ew',padx=8);ttk.Button(main,text='Escolher foto',command=pick_photo).grid(row=7,column=2,sticky='ew')
    cphoto=ttk.Combobox(main,textvariable=photo_choice);cphoto.grid(row=8,column=1,columnspan=2,sticky='ew',padx=(8,0));ttk.Label(main,text='Pessoa da foto').grid(row=8,column=0,sticky='w')
    ttk.Label(main,text='Ou vincular foto existente').grid(row=9,column=0,sticky='w');cex=ttk.Combobox(main,textvariable=existing,values=['']+[x['file'] for x in read_json(INDEX,[])],state='readonly');cex.grid(row=9,column=1,columnspan=2,sticky='ew',padx=(8,0));cex.bind('<<ComboboxSelected>>',lambda e:photo.set(''))
    ttk.Label(main,text='Legenda / contexto').grid(row=10,column=0,sticky='w');ttk.Entry(main,textvariable=caption).grid(row=10,column=1,columnspan=2,sticky='ew',padx=(8,0),pady=4)
    ttk.Label(main,text='Crédito / procedência').grid(row=11,column=0,sticky='w');ttk.Entry(main,textvariable=credit).grid(row=11,column=1,sticky='ew',padx=8);ttk.Checkbutton(main,text='Foto de grupo',variable=group).grid(row=11,column=2,sticky='w')
    def filter_combo(combo,var):
        value=var.get().casefold();combo['values']=[x for x in choices if value in x.casefold()] if value else list(choices)
    for combo,var in [(cbio,bio_choice),(cphoto,photo_choice)]:combo.bind('<KeyRelease>',lambda e,c=combo,v=var:filter_combo(c,v))
    def prepare_click():
        nonlocal pending_push
        if pending_push:messagebox.showwarning('Publicação pendente','Tente publicar o commit anterior antes de preparar outra atualização.');return
        try:
            bi=choices.get(bio_choice.get()) if edit_bio.get() else None
            pi=choices.get(photo_choice.get()) if photo.get() or existing.get() else None
            if edit_bio.get() and not bi:raise ValueError('Selecione uma pessoa da lista para a biografia.')
            if (photo.get() or existing.get()) and not pi:raise ValueError('Selecione uma pessoa da lista para a foto.')
            if not messagebox.askyesno('Preparar arquivos públicos','Confirma que o texto e a fotografia podem ser publicados? O GEDCOM original ficará privado.'):return
            changes,db=prepare(ged.get() or None,bi,editor.get('1.0','end') if bi else None,photo.get() or None,pi,caption.get(),credit.get(),group.get(),existing.get() or None)
            prepared.update(changes);ged.set('');photo.set('');existing.set('');edit_bio.set(False);set_choices(db);cex['values']=['']+[x['file'] for x in read_json(INDEX,[])];status.set(f'Preparado: {len(prepared)} arquivo(s) público(s). Clique em Publicar quando estiver pronto.')
            publish_btn['state']='normal'
        except (PublicIdentityError,PublicationIntegrityError) as e:show_identity_report(e)
        except Exception as e:messagebox.showerror('Não foi possível preparar',str(e))
    def publish(confirmed=False):
        nonlocal pending_push,staged_by_updater
        try:
            if not pending_push:
                if not prepared:return
                verify_repo()
                paths=sorted(str(x.relative_to(BASE)) for x in prepared)
                staged=set(git('diff','--cached','--name-only').splitlines())
                if staged and (not staged_by_updater or not staged.issubset(paths)):raise ValueError('Há outros arquivos preparados no Git. Revise-os antes de publicar.')
                git('var','GIT_AUTHOR_IDENT')
                git('fetch','origin','main')
                if git('rev-parse','HEAD')!=git('rev-parse','origin/main'):raise ValueError('A cópia local não está sincronizada com origin/main. Sincronize-a antes de publicar; não será feito envio forçado.')
                if not confirmed and not messagebox.askyesno('Publicar no GitHub','Publicar somente as alterações preparadas no repositório oficial jsinatro/endogamiabarbalhense?'):return
                git('add','--',*paths)
                staged_by_updater=True
                if not git('diff','--cached','--name-only'):
                    prepared.clear();staged_by_updater=False;publish_btn['state']='disabled';status.set('Nenhuma alteração a publicar.');return
                git('commit','-m','Atualiza acervo Endogamia Barbalhense')
                pending_push=True
            git('push','origin','main')
            pending_push=False;staged_by_updater=False;prepared.clear();publish_btn['state']='disabled';status.set('Publicação enviada. Aguarde a atualização do GitHub Pages.')
            messagebox.showinfo('Publicado','Atualização enviada ao GitHub. Aguarde alguns instantes para o site atualizar.')
        except Exception as e:messagebox.showerror('Publicação não concluída',f'{git_error(e)}\n\nOs arquivos permanecem na sua cópia local. Verifique conexão/autenticação Git e tente publicar novamente.')

    def quick_gedcom():
        if pending_push or prepared:
            messagebox.showwarning('Atualização pendente','Conclua a publicação pendente antes de iniciar outro GEDCOM.');return
        if ged.get() or photo.get() or existing.get() or edit_bio.get():
            messagebox.showwarning('Edição em andamento','Finalize a edição atual antes de usar a atualização direta de GEDCOM.');return
        path=filedialog.askopenfilename(title='Selecionar GEDCOM mestre privado',filetypes=[('GEDCOM','*.ged *.gedcom'),('Todos','*')])
        if not path:return
        try:
            status.set('Sincronizando com o GitHub…');root.update_idletasks()
            sync_repository()
            base_head=git('rev-parse','HEAD')
            previous=read_json(DATA,{})
            set_choices(previous)
            cex['values']=['']+[x['file'] for x in read_json(INDEX,[])]
            status.set('Validando GEDCOM localmente…');root.update_idletasks()
            source=Path(path).read_text(encoding='utf-8-sig')
            db=build(source,previous)
            summary=guard_catalog_references(previous,db,source)
            if previous.get('individuals')==db.get('individuals') and previous.get('legacyIds',{})==db.get('legacyIds',{}) and summary['families_old']==summary['families_new']:
                status.set('GEDCOM já sincronizado. Nenhuma mudança no catálogo público.')
                messagebox.showinfo('Nada a publicar','O catálogo público já corresponde ao GEDCOM selecionado.');return
            preview=(f"Pessoas públicas: {summary['old']} → {summary['new']}\n"
                     f"Famílias: {summary['families_old']} → {summary['families_new']}\n\n"
                     f"Novas pessoas: {summary['added']}\n"
                     f"Registros alterados: {summary['modified']}\n"
                     f"Removidas do recorte: {summary['removed']}\n\n"
                     "Serão enviados o catálogo público e as páginas SEO derivadas dele. GEDCOM mestre, fotos e biografias não serão modificados.\n\nPublicar agora?")
            if summary['removed'] and not messagebox.askyesno('Confirmar retirada do catálogo',f"Confirma a retirada intencional de {summary['removed']} ficha(s) pública(s), ainda identificadas no GEDCOM mestre?"):
                set_choices(previous);return
            if not messagebox.askyesno('Revisar e publicar GEDCOM',preview):
                set_choices(previous);return
            if git('status','--porcelain','--untracked-files=all') or git('rev-parse','HEAD')!=base_head:
                raise ValueError('A cópia local mudou durante a revisão. Nenhum catálogo foi gravado; tente novamente.')
            seo=seo_changes(db,BIO.read_text(encoding="utf-8"),read_json(INDEX,[]),BASE)
            write_atomic(DATA,json.dumps(db,ensure_ascii=False,separators=(',',':')).encode())
            seo_apply(seo)
            prepared.update(seo);prepared.add(DATA);set_choices(db);publish_btn['state']='normal'
            publish(confirmed=True)
        except (PublicIdentityError,PublicationIntegrityError) as e:
            status.set('GEDCOM não publicado: revise as pendências.');show_identity_report(e)
        except Exception as e:
            status.set('GEDCOM não publicado. Revise o aviso.')
            messagebox.showerror('Atualização não concluída',git_error(e))
    def open_blog():
        if pending_push or prepared or ged.get() or photo.get() or existing.get() or edit_bio.get():
            messagebox.showwarning('Atualização em andamento','Conclua a atualização atual antes de editar o blog.');return
        try:
            status.set('Sincronizando com o GitHub…');root.update_idletasks()
            if sync_repository():
                status.set('Nova versão sincronizada. Reinicie o Atualizador.')
                messagebox.showinfo('Nova versão','Feche e abra o Atualizador novamente para carregar os geradores atualizados.');return
            base_head=git('rev-parse','HEAD')
            def accept(changes,url):
                if git('status','--porcelain','--untracked-files=all') or git('rev-parse','HEAD')!=base_head:
                    raise ValueError('A cópia local mudou durante a edição. Salve o rascunho, reinicie e tente novamente.')
                for path,content in changes.items():
                    if content is None:raise ValueError('A edição do blog não pode excluir fichas.')
                    path.relative_to(BASE)
                for path,content in changes.items():write_atomic(path,content)
                prepared.update(changes);publish_btn['state']='normal'
                status.set('Postagem preparada: '+url+' — clique em Publicar no GitHub.')
            open_editor(root,BASE,accept)
        except Exception as e:messagebox.showerror('Editor do blog',git_error(e))
    buttons=ttk.Frame(main);buttons.grid(row=12,column=0,columnspan=3,sticky='ew',pady=(14,4));ttk.Button(buttons,text='Atualizar GEDCOM direto',command=quick_gedcom).pack(side='left',padx=(0,12));ttk.Button(buttons,text='Preparar atualização',command=prepare_click).pack(side='left');ttk.Button(buttons,text='Blog / Postagens',command=open_blog).pack(side='left',padx=8);publish_btn=ttk.Button(buttons,text='Publicar no GitHub',command=publish,state='disabled');publish_btn.pack(side='left',padx=10)
    ttk.Label(main,textvariable=status,wraplength=880).grid(row=13,column=0,columnspan=3,sticky='w',pady=5)
    set_choices(current);root.mainloop()

if __name__=='__main__':
    gui()
