"""Offline tests of semantic model routing; never call a real model API."""
import os
import unittest
from unittest.mock import patch
from app.classifier import classify

class SemanticTests(unittest.TestCase):
    def test_generic_rule_can_use_model(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING": "true"}), \
             patch("app.classifier._fallback", return_value="internet") as model:
            self.assertEqual(classify("интернет не работает"), {"intent":"internet","source":"gigachat"})
            self.assertEqual(model.call_count,1)

    def test_new_faq_can_use_model(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING": "true"}), \
             patch("app.classifier._fallback", return_value="sms_receive") as model:
            self.assertEqual(classify("не приходят смс")["source"],"gigachat")
            self.assertEqual(model.call_count,1)

    def test_model_cannot_choose_write_route(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING": "true"}), \
             patch("app.classifier._fallback", return_value="activate"):
            self.assertEqual(classify("баланс")["intent"],"balance")

    def test_write_rules_and_local_fallback(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING": "true"}), \
             patch("app.classifier._fallback", return_value="unclear") as model:
            self.assertEqual(classify("подключите пакет интернета")["intent"],"activate")
            model.assert_not_called()
            self.assertEqual(classify("не приходят смс")["source"],"learned")

    def test_no_unknown_tokens_sent(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING": "true"}), \
             patch("app.classifier._fallback", return_value="sms_receive") as model:
            classify("Иван Иванов 9000000011 secretmarker не приходят смс")
            text, allowed = model.call_args.args
            self.assertNotIn("secretmarker",text)
            self.assertNotIn("9000000011",text)
            self.assertNotIn("иван",text)
            self.assertNotIn("activate",allowed)

    def test_generic_model_cannot_override_specific_volte(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING":"true"}), \
             patch("app.classifier._fallback", return_value="settings") as model:
            self.assertEqual(classify("Как включить VoLTE")["intent"], "volte")
            self.assertEqual(model.call_count, 1)

    def test_internet_not_confused_with_absence_of_signal(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING":"true"}), \
             patch("app.classifier._fallback", return_value="no_connection"):
            self.assertEqual(classify("Не работает интернет")["intent"], "internet")

    def test_semantic_disagreement_never_retries_with_write_allowlist(self):
        with patch.dict(os.environ, {"ML_SEMANTIC_ROUTING":"true"}), \
             patch("app.classifier._fallback", return_value="unclear") as model:
            self.assertEqual(classify("телефон")["intent"], "unclear")
            model.assert_called_once()

if __name__ == "__main__":
    unittest.main()
