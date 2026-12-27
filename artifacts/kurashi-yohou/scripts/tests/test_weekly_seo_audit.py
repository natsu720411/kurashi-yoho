import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from io import BytesIO
from datetime import date
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from weekly_seo_audit import windows, totals, indexed, candidates, ga_rows, render, api, page_ranking_trends, last_edited_page
class TestAudit(unittest.TestCase):
    def test_windows(self):
        current,previous=windows(date(2026,11,24))
        self.assertEqual(tuple(map(str,current)),("2026-10-25","2026-11-21"))
        self.assertEqual(tuple(map(str,previous)),("2026-09-27","2026-10-24"))
    def test_empty_data(self):
        self.assertEqual(totals({})["clicks"],0)
        self.assertEqual(indexed({}),{})
    def test_small_impressions_excluded(self):
        current={("small",):dict(clicks=0,impressions=15,ctr=0,position=9),
                 ("real",):dict(clicks=0,impressions=100,ctr=0,position=11)}
        self.assertEqual(len(candidates(current,{})),1)
        self.assertEqual(candidates(current,{})[0][0],("real",))
    def test_ga4_event_rows(self):
        response={"dimensionHeaders":[{"name":"eventName"}],"rows":[{"dimensionValues":[{"value":"comparison_input_start"}],"metricValues":[{"value":"4"}]}]}
        self.assertEqual(ga_rows(response)[0]["eventCount"],4)
    def test_http_403_reports_the_failing_google_service_without_leaking_credentials(self):
        payload=b'{"error":{"code":403,"status":"PERMISSION_DENIED"}}'
        for url,label in (
            ("https://www.googleapis.com/webmasters/v3/sites/example/searchAnalytics/query","Search Console"),
            ("https://analyticsdata.googleapis.com/v1beta/properties/123:runReport","GA4 Data API")
        ):
            with self.subTest(service=label):
                error=HTTPError(url,403,"Forbidden",{},BytesIO(payload))
                with patch('weekly_seo_audit.urlopen',side_effect=error):
                    with self.assertRaises(RuntimeError) as context:
                        api(url,{},"DO_NOT_DISPLAY_SECRET_TOKEN")
                self.assertIn(label,str(context.exception))
                self.assertIn("403",str(context.exception))
                self.assertIn("PERMISSION_DENIED",str(context.exception))
                self.assertNotIn("DO_NOT_DISPLAY_SECRET_TOKEN",str(context.exception))
    def test_ga4_403_does_not_hide_search_console_results(self):
        periods=windows(date(2026,11,24))
        site=dict(clicks=3,impressions=100,ctr=.03,position=19)
        output=render(*periods,(site,site),{"クエリ":({}, {})},None,"GA4 Data API HTTP 403（コード: PERMISSION_DENIED）")
        self.assertIn("Search Consoleの集計は取得済み",output)
        self.assertIn("GA4 Data API HTTP 403",output)
        self.assertIn("100",output)
        self.assertNotIn("GA4\\n未設定",output)
    def test_realtime_events_appear_without_private_details(self):
        period=windows(date(2026,11,24))
        zero=dict(clicks=0,impressions=0,ctr=0,position=0)
        live={"dimensionHeaders":[{"name":"eventName"}],
            "rows":[{"dimensionValues":[{"value":"comparison_tool_view"}],
                     "metricValues":[{"value":"2"}]}]}
        output=render(*period,(zero,zero),{},None,None,live)
        self.assertIn("リアルタイム点検",output)
        self.assertIn("comparison_tool_view",output)
    def test_ga4_pageviews_separate_samples_and_real_completions(self):
        periods=windows(date(2026,11,24))
        zero=dict(clicks=0,impressions=0,ctr=0,position=0)
        def event_rows(rows, dimensions):
            return {"dimensionHeaders":[{"name":x} for x in dimensions],
                    "rows":[{"dimensionValues":[{"value":str(v)} for v in attrs],
                             "metricValues":[{"value":str(count)}]} for attrs,count in rows]}
        events=event_rows([(("page_view",),5),(("comparison_sample_preview",),2),
                           (("comparison_calculation_complete",),1)],["eventName"])
        per_page=event_rows([(("page_view","/moving-value-calculator/"),3),
                             (("comparison_calculation_complete","/moving-value-calculator/"),1)],
                            ["eventName","pagePath"])
        result=render(*periods,(zero,zero),{},{"events":(events,events),"page":per_page})
        self.assertIn("サンプル",result.replace("comparison_sample_preview","サンプル"))
        self.assertIn("比較",result)
        self.assertIn("閲覧イベント",result)
        self.assertIn("引っ越し比較 | 3 | 1",result)
        self.assertIn("固有利用者数",result)

    def test_page_ranking_with_recent_revision_and_small_samples(self):
        now={("https://kurashi-yoho.vercel.app/appliance-replacement-guide/",):
             dict(clicks=0,impressions=20,ctr=0,position=15.5),
             ("https://kurashi-yoho.vercel.app/car-cost-guide/",):
             dict(clicks=0,impressions=6,ctr=0,position=8)}
        old={("https://kurashi-yoho.vercel.app/appliance-replacement-guide/",):
             dict(clicks=0,impressions=15,ctr=0,position=18.2)}
        mods={"https://kurashi-yoho.vercel.app/appliance-replacement-guide/":date(2026,12,20),
              "https://kurashi-yoho.vercel.app/car-cost-guide/":date(2026,12,27)}
        output=page_ranking_trends(now,old,date(2026,12,24),mods)
        self.assertIn("+2.7",output)
        self.assertIn("変更後14日未満",output)
        self.assertIn("効果未反映",output)
        self.assertIn("比較保留",output)
    def test_page_ranking_28_day_status_and_unsafe_origin(self):
        site="https://kurashi-yoho.vercel.app/homeowner-expenses-guide/"
        row={(site,):dict(clicks=0,impressions=25,ctr=0,position=19)}
        output=page_ranking_trends(row,row,date(2026,12,24),{site:date(2026,11,20)})
        self.assertIn("28日以上",output)
        self.assertIsNone(last_edited_page("https://example.net/private/"))
    def test_render(self):
        periods=windows(date(2026,11,24))
        zeros=dict(clicks=0,impressions=0,ctr=0,position=0)
        out=render(*periods,(zeros,zeros),{"クエリ":({},{})})
        self.assertIn("2026-11-21",out)
        self.assertIn("読み取り専用",out)
if __name__=="__main__":unittest.main()
