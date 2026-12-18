/**
 * Chat Service - Com IA Integrada
 */

const ChatService = {
  API_BASE_URL: window.location.origin,

  /**
   * Envia mensagem e recebe resposta da IA
   */
  async sendMessageStream(content, alunoId, disciplinaId, callbacks, anexos) {
    if (!content || !content.trim()) {
      throw new Error('Mensagem não pode estar vazia');
    }

    var trimmedContent = content.trim();
    var onChunk = callbacks.onChunk || function() {};
    var onDone = callbacks.onDone || function() {};
    var onError = callbacks.onError || function() {};

    var controller = new AbortController();
    var stallTimer = null;
    var finalizado = false;
    function resetStall() {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(function() { controller.abort(); }, 90000);
    }
    resetStall();

    try {
      var body = {
        message: trimmedContent,
        conversation_id: ChatStore.state.activeConversationId
      };
      if (alunoId) body.aluno_id = alunoId;
      if (disciplinaId) body.disciplina_id = disciplinaId;
      if (anexos && anexos.length > 0) body.anexos = anexos;

      var response = await acolheFetch(this.API_BASE_URL + '/api/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream'
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      if (!response.ok) {
        var detail = 'Erro na API';
        try {
          var errorData = await response.json();
          detail = errorData.detail || detail;
        } catch (_) {}

        if (response.status === 404 && body.conversation_id) {
          ChatStore.state.activeConversationId = null;
          ChatStore.save();
          body.conversation_id = null;
          response = await acolheFetch(this.API_BASE_URL + '/api/chat/stream', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Accept': 'text/event-stream'
            },
            body: JSON.stringify(body)
          });
          if (!response.ok) {
            var detail2 = 'Erro na API';
            try {
              var errorData2 = await response.json();
              detail2 = errorData2.detail || detail2;
            } catch (_) {}
            throw new Error(detail2);
          }
        } else {
          throw new Error(detail);
        }
      }

      var reader = response.body.getReader();
      var decoder = new TextDecoder();
      var buffer = '';
      var userMessage = null;
      var conversationId = null;
      var alunoIdResult = null;
      var alunoNomeResult = null;
      var fullContent = '';

      while (true) {
        var result = await reader.read();
        resetStall();
        if (result.done) break;

        buffer += decoder.decode(result.value, { stream: true });
        var lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (var i = 0; i < lines.length; i++) {
          var line = lines[i].trim();
          if (line.indexOf('data: ') !== 0) continue;
          var jsonStr = line.substring(6);
          if (!jsonStr) continue;

          try {
            var event = JSON.parse(jsonStr);
          } catch (_) {
            continue;
          }

          if (event.type === 'user_message') {
            userMessage = event.message;
          } else if (event.type === 'conversation_id') {
            conversationId = event.conversation_id;
            if (conversationId && !ChatStore.state.activeConversationId) {
              ChatStore.state.activeConversationId = conversationId;
              var newConv = {
                id: conversationId,
                title: trimmedContent.substring(0, 50) + (trimmedContent.length > 50 ? '...' : ''),
                messages: [],
                created_at: new Date().toISOString(),
                aluno_id: alunoId || null,
                aluno_nome: null,
                disciplina_id: disciplinaId || null
              };
              ChatStore.state.conversations.unshift(newConv);
              ChatStore.save();
              if (typeof ChatUI !== 'undefined') {
                if (ChatUI.renderSidebar) {
                  ChatUI.renderSidebar(conversationId);
                } else if (ChatUI.renderConversations) {
                  ChatUI.renderConversations(ChatStore.getAllConversations(), conversationId);
                }
              }
            }
          } else if (event.type === 'meta') {
            alunoIdResult = event.aluno_id || null;
            alunoNomeResult = event.aluno_nome || null;
          } else if (event.type === 'chunk') {
            fullContent += event.content;
            onChunk(event.content, fullContent);
          } else if (event.type === 'error') {
            fullContent += event.content;
            onError(event.content, fullContent);
          } else if (event.type === 'done') {
            finalizado = true;
            onDone({
              userMessage: userMessage,
              assistantMessage: event.message || { role: 'assistant', content: fullContent },
              conversationId: conversationId,
              alunoId: alunoIdResult,
              alunoNome: alunoNomeResult
            });
          }
        }
      }
    } catch (error) {
      throw error;
    } finally {
      if (stallTimer) clearTimeout(stallTimer);
    }
  },


  /**
   * Gera conteúdo educacional adaptado
   */
  async generateEducationalContent(tema, perfilAluno) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/educational-content`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          tema: tema,
          perfil_aluno: perfilAluno
        })
      });

      if (!response.ok) {
        throw new Error('Erro ao gerar conteúdo');
      }

      const data = await response.json();
      return data.conteudo;

} catch (error) {
throw error;
}
},

  /**
   * Carrega conversas do backend
   */
  async loadConversations() {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations`);

      if (response.ok) {
        const conversations = await response.json();
        ChatStore.state.conversations = conversations.map(function(c) {
          return {
            id: c.id,
            title: c.title,
            messages: c.messages || [],
            created_at: c.created_at,
            aluno_id: c.aluno_id || null,
            aluno_nome: c.aluno_nome || null,
            disciplina_id: c.disciplina_id || null,
            disciplina_descricao: c.disciplina_descricao || null,
            disciplina_sigla: c.disciplina_sigla || null
          };
        });
        ChatStore.save();
        return ChatStore.getAllConversations();
      }
    } catch (error) {
      ChatUI.showToast('Erro ao criar conversa');
    }
    return null;
  },

  /**
   * Lista disciplinas do usuário (para o seletor de disciplina do chat)
   */
  async listarDisciplinas() {
    try {
      var semestre = (typeof SEMESTRE_VIGENTE !== 'undefined' && SEMESTRE_VIGENTE) || '';
      var url = `${this.API_BASE_URL}/auth/disciplinas`;
      if (semestre) url += '?semestre=' + encodeURIComponent(semestre);
      const response = await acolheFetch(url);
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao listar disciplinas:', error);
    }
    return [];
  },

  /**
   * Obtém ou cria conversa vinculada a uma disciplina
   */
  async getOrCreateConversaByDisciplina(disciplinaId) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations/disciplina/${disciplinaId}`, {
        method: 'POST'
      });
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      ChatUI.showToast('Erro ao abrir conversa da disciplina');
    }
    return null;
  },

  /**
   * Envia o arquivo de ementa de uma disciplina
   */
  async salvarEmenta(disciplinaId, file) {
    try {
      var formData = new FormData();
      formData.append('file', file);
      const response = await acolheFetch(`${this.API_BASE_URL}/auth/disciplinas/${disciplinaId}/ementa`, {
        method: 'PUT',
        body: formData
      });
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao salvar ementa:', error);
    }
    return null;
  },

  /**
   * Cria nova conversa
   */
  async createNewConversation(alunoId) {
    try {
      const body = { title: 'Nova conversa' };
      if (alunoId) body.aluno_id = alunoId;

      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      });

      if (response.ok) {
        const conversation = await response.json();
        return conversation;
      }
    } catch (error) {
      ChatUI.showToast('Erro ao criar conversa');
    }
    return null;
  },

  /**
   * Envia um arquivo de anexo para a conversa.
   * Para professores, o anexo tambem e registrado como material da disciplina.
   */
  async uploadAnexo(file, disciplinaId) {
    try {
      var formData = new FormData();
      formData.append('file', file);
      if (disciplinaId) formData.append('disciplina_id', disciplinaId);
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/anexos`, {
        method: 'POST',
        body: formData
      });
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao enviar anexo:', error);
    }
    return null;
  },

  /**
   * Remove um anexo ainda nao enviado
   */
  async removerAnexo(anexoId) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/anexos/${anexoId}`, {
        method: 'DELETE'
      });
      if (response.ok) return true;
    } catch (error) {
      console.error('Erro ao remover anexo:', error);
    }
    return false;
  },

  /**
   * Lista os anexos vinculados a uma conversa
   */
  async listarAnexosConversa(conversaId) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/anexos?conversa_id=${encodeURIComponent(conversaId)}`);
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao listar anexos da conversa:', error);
    }
    return [];
  },

  /**
   * Renomeia uma conversa
   */
  async renomearConversa(id, titulo) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titulo: titulo })
      });
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao renomear conversa:', error);
    }
    return null;
  },

  /**
   * Deleta conversa
   */
  async deleteConversation(id) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations/${id}`, {
        method: 'DELETE'
      });
      if (!response.ok) {
        console.error('Erro ao deletar conversa:', response.status);
        ChatUI.showToast('Erro ao excluir conversa');
        return false;
      }
      return true;
    } catch (error) {
      console.error('Erro ao deletar conversa:', error);
      ChatUI.showToast('Erro ao excluir conversa');
      return false;
    }
  },

  getActiveConversation() {
    return ChatStore.getActiveConversation();
  },

  getConversationsHistory() {
    return ChatStore.getAllConversations();
  },

  async searchAlunos(query) {
    if (!query || query.trim().length < 2) return [];
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/alunos/busca?q=${encodeURIComponent(query.trim())}`);
      if (response.ok) {
        return await response.json();
      }
  } catch (error) {
  }
  return [];
  },

  async loadConversationHistory(conversationId) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations/${conversationId}`);
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao carregar histórico da conversa:', error);
    }
    return null;
  },

  async vincularAluno(conversationId, alunoId) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations/${conversationId}/aluno/${alunoId}`, {
        method: 'PUT'
      });
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao vincular aluno:', error);
    }
    return null;
  },

  async desvincularAluno(conversationId) {
    try {
      const response = await acolheFetch(`${this.API_BASE_URL}/api/chat/conversations/${conversationId}/aluno`, {
        method: 'DELETE'
      });
      if (response.ok) {
        return await response.json();
      }
    } catch (error) {
      console.error('Erro ao desvincular aluno:', error);
    }
    return null;
  }
};

window.ChatService = ChatService;
