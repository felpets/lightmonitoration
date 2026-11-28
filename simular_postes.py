"""Envia leituras sintéticas dos postes cadastrados para simulação."""

import argparse
import json
import math
import random
import re
import sys
import time
import uuid
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener


CONFIG_PADRAO = Path(__file__).with_name("postes-simulacao.local")


class SemRedirecionamento(HTTPRedirectHandler):
    """Mantém o token do dispositivo restrito ao destino configurado."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def carregar_config(caminho):
    dados = json.loads(caminho.read_text(encoding="utf-8-sig"))
    if not isinstance(dados, dict):
        raise ValueError("Configuração inválida.")
    destino = dados.get("endpoint")
    if not isinstance(destino, str) or not re.fullmatch(
        r"https://[a-z0-9-]+\.supabase\.co/functions/v1/telemetria", destino
    ):
        raise ValueError("Informe a URL HTTPS da função telemetria do Supabase.")
    postes = dados.get("postes")
    if not isinstance(postes, list) or not postes:
        raise ValueError("O arquivo precisa listar os postes de simulação.")
    ids = set()
    for poste in postes:
        if not isinstance(poste, dict):
            raise ValueError("Cadastro de poste inválido.")
        poste_id = poste.get("id")
        token = poste.get("token")
        if type(poste_id) is not int or poste_id <= 0 or poste_id in ids:
            raise ValueError("Cada poste precisa de um ID positivo e único.")
        if not isinstance(token, str) or not re.fullmatch(r"[a-f0-9]{64}", token):
            raise ValueError(f"Token inválido para o poste {poste_id}.")
        ids.add(poste_id)
    return destino, postes


def enviar(cliente, destino, token, leitura):
    requisicao = Request(
        destino,
        data=json.dumps(leitura).encode("utf-8"),
        headers={"Content-Type": "application/json", "X-Device-Token": token},
        method="POST",
    )
    # A mesma leitura conserva o UUID e o horário mesmo após uma falha de rede.
    for tentativa in range(3):
        try:
            with cliente.open(requisicao, timeout=10) as resposta:
                if resposta.status in (200, 201):
                    return f"HTTP {resposta.status}"
                raise RuntimeError(f"HTTP inesperado {resposta.status}")
        except HTTPError as erro:
            status = erro.code
            erro.close()
            if (status != 429 and status < 500) or tentativa == 2:
                raise RuntimeError(f"HTTP {status}") from None
        except (URLError, TimeoutError):
            if tentativa == 2:
                raise RuntimeError("falha de conexão após três tentativas") from None
        time.sleep(2 ** tentativa)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", type=Path, default=CONFIG_PADRAO)
    parser.add_argument("--ciclos", type=int, default=1, help="Leituras por poste (padrão: 1).")
    parser.add_argument("--intervalo", type=float, default=5, help="Segundos entre ciclos (padrão: 5).")
    parser.add_argument(
        "--taxa-falhas",
        type=float,
        default=0,
        metavar="PROBABILIDADE",
        help="Probabilidade de falha por leitura, de 0 a 1. Falhas podem abrir chamados.",
    )
    args = parser.parse_args()
    if args.ciclos < 1 or not math.isfinite(args.intervalo) or args.intervalo <= 0:
        parser.error("Informe ao menos um ciclo e um intervalo positivo.")
    if not 0 <= args.taxa_falhas <= 1:
        parser.error("A taxa de falhas deve estar entre 0 e 1.")
    try:
        destino, postes = carregar_config(args.config)
    except json.JSONDecodeError:
        parser.error("Arquivo de configuração com JSON inválido.")
    except OSError:
        parser.error(f"Não foi possível ler {args.config}.")
    except ValueError as erro:
        parser.error(str(erro))

    cliente = build_opener(SemRedirecionamento())
    erros = 0
    for ciclo in range(1, args.ciclos + 1):
        for poste in postes:
            movimento = random.random() < 0.5
            falha = random.random() < args.taxa_falhas
            intensidade = 100 if movimento else 50
            if falha:
                intensidade = 0
            leitura = {
                "poste_id": poste["id"],
                "evento_id": str(uuid.uuid4()),
                "registrado_em": datetime.now(timezone.utc)
                .isoformat(timespec="milliseconds")
                .replace("+00:00", "Z"),
                "movimento_pir": movimento,
                "intensidade": intensidade,
                "falha": falha,
            }
            prefixo = f"Ciclo {ciclo}/{args.ciclos} | Poste {poste['id']}"
            try:
                resultado = enviar(cliente, destino, poste["token"], leitura)
                print(f"{prefixo} | {intensidade}% | falha: {'sim' if falha else 'não'} | {resultado}", flush=True)
            except RuntimeError as erro:
                erros += 1
                print(f"{prefixo} | {erro}", file=sys.stderr, flush=True)
        if ciclo < args.ciclos:
            time.sleep(args.intervalo)
    return 1 if erros else 0


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nSimulação interrompida.", file=sys.stderr)
        sys.exit(130)
