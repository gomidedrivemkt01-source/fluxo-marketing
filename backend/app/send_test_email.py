"""Send one test message: python -m app.send_test_email pessoa@empresa.com"""

import sys

from app.mailer import MailError, send_mail


def main(arguments: list[str]) -> int:
    if len(arguments) != 1 or "@" not in arguments[0]:
        print("Uso: python -m app.send_test_email pessoa@empresa.com")
        return 2
    try:
        send_mail(
            arguments[0],
            "Teste de envio do Fluxo Marketing",
            "O envio de e-mails do Fluxo Marketing está funcionando.",
        )
    except MailError as error:
        print(error)
        return 1
    print("Mensagem entregue ao servidor de e-mail. Confira a caixa de entrada e o spam.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
