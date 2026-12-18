from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from starlette.responses import StreamingResponse
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.dependencies import AuthData, get_current_usuario, require_napne, require_professor_or_napne
from backend.schemas.chat import (
    ChatRequisicao,
    ChatResposta,
    ConversaCriar,
    ConversaResposta,
    ConteudoEducacionalRequisicao,
    ConteudoEducacionalResposta,
    RenomearConversaRequest,
    AnexoConversaResponse,
)
from backend.services.chat_service import ChatService

router = APIRouter(prefix="/api/chat", tags=["Chat"])


def _service(db: Session = Depends(get_db)) -> ChatService:
    return ChatService(db)


@router.post(
    "/anexos",
    response_model=AnexoConversaResponse,
    status_code=status.HTTP_201_CREATED,
)
async def enviar_anexo(
    file: UploadFile = File(...),
    disciplina_id: Optional[int] = Form(None),
    auth_data: AuthData = Depends(require_professor_or_napne),
    service: ChatService = Depends(_service),
):
    anexo = await service.enviar_anexo_conversa(
        usuario_id=auth_data.usuario.id,
        file=file,
        disciplina_id=disciplina_id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
    )
    return AnexoConversaResponse.model_validate(anexo)


@router.get(
    "/anexos",
    response_model=list[AnexoConversaResponse],
)
async def listar_anexos(
    conversa_id: Optional[str] = None,
    auth_data: AuthData = Depends(require_professor_or_napne),
    service: ChatService = Depends(_service),
):
    return service.listar_anexos_conversa(conversa_id, auth_data.usuario.id)


@router.delete(
    "/anexos/{anexo_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def remover_anexo(
    anexo_id: int,
    auth_data: AuthData = Depends(require_professor_or_napne),
    service: ChatService = Depends(_service),
):
    service.remover_anexo_conversa(anexo_id, auth_data.usuario.id)
    return None


@router.post(
    "/conversations",
    response_model=ConversaResposta,
    response_model_by_alias=False,
    status_code=status.HTTP_201_CREATED,
)
async def criar_conversa(
	dados: ConversaCriar,
	auth_data: AuthData = Depends(get_current_usuario),
	service: ChatService = Depends(_service),
):
    return await service.criar_conversa(dados, usuario_id=auth_data.usuario.id)


@router.post(
    "/conversations/disciplina/{disciplina_id}",
    response_model=ConversaResposta,
    response_model_by_alias=False,
)
async def obter_ou_criar_conversa_disciplina(
    disciplina_id: int,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    return await service.obter_ou_criar_conversa_disciplina(
        disciplina_id=disciplina_id,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
        suap_id=auth_data.usuario.suap_id,
    )


@router.get(
    "/conversations",
    response_model=list[ConversaResposta],
    response_model_by_alias=False,
)
async def listar_conversas(
 auth_data: AuthData = Depends(get_current_usuario),
 disciplina_id: Optional[int] = None,
 service: ChatService = Depends(_service),
):
    return service.listar_conversas(
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
        disciplina_id=disciplina_id,
    )


@router.get(
    "/conversations/{conversa_id}",
    response_model=ConversaResposta,
    response_model_by_alias=False,
)
async def obter_conversa(
    conversa_id: str,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    return service.obter_conversa(
        conversa_id,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
    )


@router.patch(
    "/conversations/{conversa_id}",
    response_model=ConversaResposta,
    response_model_by_alias=False,
)
async def renomear_conversa(
    conversa_id: str,
    dados: RenomearConversaRequest,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    return service.renomear_conversa(
        conversa_id,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
        titulo=dados.titulo,
    )


@router.put(
    "/conversations/{conversa_id}/aluno/{aluno_id}",
    response_model=ConversaResposta,
    response_model_by_alias=False,
)
async def vincular_aluno_conversa(
    conversa_id: str,
    aluno_id: int,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    return await service.vincular_aluno(
        conversa_id=conversa_id,
        aluno_id=aluno_id,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
    )


@router.delete(
    "/conversations/{conversa_id}/aluno",
    response_model=ConversaResposta,
    response_model_by_alias=False,
)
async def desvincular_aluno_conversa(
    conversa_id: str,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    return await service.desvincular_aluno(
        conversa_id=conversa_id,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
    )


@router.post("/send", response_model=ChatResposta, response_model_by_alias=False)
async def enviar_mensagem(
    dados: ChatRequisicao,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    return await service.enviar_mensagem(
        dados,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
    )


@router.post("/stream")
async def enviar_mensagem_stream(
    dados: ChatRequisicao,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    generator = service.enviar_mensagem_stream(
        dados,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
    )
    return StreamingResponse(
        generator,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.post(
    "/educational-content",
    response_model=ConteudoEducacionalResposta,
    response_model_by_alias=False,
)
async def gerar_conteudo_educacional(
 dados: ConteudoEducacionalRequisicao,
 auth_data: AuthData = Depends(require_napne),
 service: ChatService = Depends(_service),
):
    return await service.gerar_conteudo_educacional(dados)


@router.delete(
    "/conversations/{conversa_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def deletar_conversa(
    conversa_id: str,
    auth_data: AuthData = Depends(get_current_usuario),
    service: ChatService = Depends(_service),
):
    await service.deletar_conversa(
        conversa_id,
        usuario_id=auth_data.usuario.id,
        tipo_perfil=auth_data.usuario.tipo_perfil,
    )
    return None
