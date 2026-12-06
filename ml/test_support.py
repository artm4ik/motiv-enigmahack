import unittest
from unittest.mock import patch

from app.classifier import classify
from app.support import explain


class SupportTest(unittest.TestCase):
    def test_synthetic_paraphrases_and_abstention(self):
        examples = {
            "Как оспорить повторное списание за тариф?": "dispute_help",
            "Кто рассматривает претензию на списание за связь?": "dispute_help",
            "Что делать, если телефон украли?": "sim_safety",
            "Как восстановить SIM после того, как украли телефон?": "sim_safety",
            "Где проверить статус пополнения счёта?": "payment_help",
            "Как узнать, прошла ли моя оплата?": "payment_help",
            "Как мне найти параметры точки доступа?": "apn_help",
        }
        with patch("app.classifier._fallback", return_value="unclear"):
            for text, intent in examples.items():
                with self.subTest(text=text):
                    result = classify(text)
                    self.assertEqual((result["intent"], result["source"]), (intent, "examples"))
            self.assertEqual(classify("Как дела сегодня?")["intent"], "unclear")
            self.assertEqual(classify("Верните деньги за двойное списание")["intent"], "handoff")
            self.assertEqual(classify("Заблокируйте номер сейчас")["intent"], "block_number")

    @patch("app.support.provider_config", return_value=("provider", "model", True, None))
    @patch("app.support.complete")
    def test_generation_only_uses_known_facts_and_checks_output(self, complete, _config):
        complete.return_value = "Сначала проверьте состояние баланса в кабинете."
        self.assertIsNone(explain("free text"))
        complete.assert_not_called()
        self.assertEqual(explain("negative_balance", "private account name"), complete.return_value)
        messages = complete.call_args.args[1]
        self.assertNotIn("private account name", str(messages))
        self.assertIn("Баланс отрицательный", str(messages))
        for unsafe in (
            "Оплатите услугу на сайте https://example.com.",
            "Остаток составляет 700 рублей.",
            "Пополните баланс на пятьсот рублей.",
            "Пришлите код из сообщения и фамилию.",
            "Я подключил услугу на вашем номере.",
        ):
            with self.subTest(unsafe=unsafe):
                complete.return_value = unsafe
                self.assertIsNone(explain("negative_balance"))


if __name__ == "__main__":
    unittest.main()
