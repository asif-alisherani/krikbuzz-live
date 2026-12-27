-- Run against a fresh migrated test DB after demo_seed.sql; no durable fixtures.
BEGIN;
DO $$
DECLARE
  ma text := 'schema-smoke';
  ta uuid := '11111111-1111-4111-8111-111111111111';
  tb uuid := '22222222-2222-4222-8222-222222222222';
  bat uuid := '10000000-0000-4000-8000-000000000001';
  nonbat uuid := '10000000-0000-4000-8000-000000000002';
  bowl uuid := '20000000-0000-4000-8000-000000000001';
  u1 uuid; u2 uuid; u3 uuid; cid uuid; iid uuid; oid uuid; bid uuid;
  k int; expected bigint[]; actual bigint[];
BEGIN
  INSERT INTO users(email_normalized,display_name,password_hash) VALUES ('one@example.invalid','Test One','not-a-login-hash') RETURNING id INTO u1;
  INSERT INTO users(email_normalized,display_name,password_hash) VALUES ('two@example.invalid','Test Two','not-a-login-hash') RETURNING id INTO u2;
  INSERT INTO users(email_normalized,display_name,password_hash) VALUES ('three@example.invalid','Test Three','not-a-login-hash') RETURNING id INTO u3;
  IF (SELECT role FROM users WHERE id=u1) <> 'FAN' THEN RAISE EXCEPTION 'fan default failed'; END IF;
  INSERT INTO matches(id,team_a_id,team_b_id,status) VALUES (ma,ta,tb,'LIVE');
  INSERT INTO match_cycles(match_id,cycle_no,overs_limit,status,started_at) VALUES (ma,1,5,'LIVE',now()) RETURNING id INTO cid;
  INSERT INTO innings(match_id,cycle_id,innings_no,ordinal,batting_team_id,bowling_team_id,status,striker_id,non_striker_id,bowler_id,started_at) VALUES (ma,cid,1,1,ta,tb,'LIVE',bat,nonbat,bowl,now()) RETURNING id INTO iid;
  INSERT INTO overs(innings_id,match_id,over_no,bowler_id) VALUES (iid,ma,1,bowl) RETURNING id INTO oid;
  UPDATE matches SET current_innings_id=iid,prediction_over_id=oid,last_innings_ordinal=1 WHERE id=ma;
  -- The over exists but belongs to another match: this must fail at the database boundary.
  BEGIN
    UPDATE matches SET prediction_over_id=oid WHERE id='demo';
    RAISE EXCEPTION 'cross-match prediction over accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  BEGIN
    INSERT INTO overs(innings_id,match_id,over_no,status,completed_at) VALUES (iid,'demo',2,'VOID',now());
    RAISE EXCEPTION 'cross-match over ownership accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  INSERT INTO predictions(user_id,over_id,bucket) VALUES (u1,oid,'LOW'),(u2,oid,'MID'),(u3,oid,'HIGH');
  BEGIN
    INSERT INTO predictions(user_id,over_id,bucket) VALUES (u1,oid,'HIGH');
    RAISE EXCEPTION 'duplicate prediction accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  UPDATE matches SET prediction_over_id=NULL WHERE id=ma;
  UPDATE overs SET status='STARTED',started_at=now() WHERE id=oid;
  INSERT INTO balls(match_id,innings_id,over_id,seq,legal,ball_in_over,bat_runs,extra_runs,extra_type,batter_id,bowler_id,score_after)
  VALUES (ma,iid,oid,1,false,1,0,1,'WIDE',bat,bowl,'{"runs":1,"wickets":0,"legalBalls":0}') RETURNING id INTO bid;
  INSERT INTO commentary(ball_id,text,source,status) VALUES (bid,'Wide, one extra run.','FALLBACK','READY');
  INSERT INTO outbox_events(match_id,event_type,ball_seq,payload,idempotency_key) VALUES (ma,'BALL_COMMITTED',1,'{"type":"ball","seq":1}',ma||':1:ball');
  BEGIN
    INSERT INTO balls(match_id,innings_id,over_id,seq,legal,ball_in_over,bat_runs,extra_runs,batter_id,bowler_id,score_after)
    VALUES (ma,iid,oid,2,false,1,0,0,bat,bowl,'{"runs":1,"wickets":0,"legalBalls":0}');
    RAISE EXCEPTION 'invalid extra accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  FOR k IN 1..6 LOOP
    INSERT INTO balls(match_id,innings_id,over_id,seq,legal,ball_in_over,bat_runs,batter_id,bowler_id,score_after)
    VALUES (ma,iid,oid,k+1,true,k,CASE WHEN k=1 THEN 4 ELSE 0 END,bat,bowl,jsonb_build_object('runs',5,'wickets',0,'legalBalls',k));
  END LOOP;
  BEGIN
    INSERT INTO balls(match_id,innings_id,over_id,seq,legal,ball_in_over,batter_id,bowler_id,score_after)
    VALUES (ma,iid,oid,8,true,1,bat,bowl,'{"runs":5,"wickets":0,"legalBalls":6}');
    RAISE EXCEPTION 'duplicate legal ball slot accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO balls(match_id,innings_id,over_id,seq,legal,ball_in_over,batter_id,bowler_id,score_after)
    VALUES (ma,iid,oid,1,true,6,bat,bowl,'{"runs":5,"wickets":0,"legalBalls":6}');
    RAISE EXCEPTION 'duplicate seq accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    UPDATE balls SET bat_runs=2 WHERE id=bid;
    RAISE EXCEPTION 'ball mutation accepted';
  EXCEPTION WHEN SQLSTATE '55000' THEN NULL; END;
  BEGIN
    INSERT INTO balls(match_id,innings_id,over_id,seq,legal,ball_in_over,batter_id,bowler_id,score_after)
    VALUES ('demo',iid,oid,(SELECT COALESCE(MAX(seq),0)+1 FROM balls WHERE match_id='demo'),false,1,bat,bowl,'{"runs":1,"wickets":0,"legalBalls":0}');
    RAISE EXCEPTION 'cross-match ball accepted';
  EXCEPTION WHEN check_violation OR foreign_key_violation THEN NULL; END;
  -- Explicit cross-match test with an otherwise valid wide:
  BEGIN
    INSERT INTO balls(match_id,innings_id,over_id,seq,legal,ball_in_over,extra_runs,extra_type,batter_id,bowler_id,score_after)
    VALUES ('demo',iid,oid,(SELECT COALESCE(MAX(seq),0)+1 FROM balls WHERE match_id='demo'),false,1,1,'WIDE',bat,bowl,'{"runs":1,"wickets":0,"legalBalls":0}');
    RAISE EXCEPTION 'cross-match ownership accepted';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
  UPDATE innings SET runs=5,legal_balls=6 WHERE id=iid;
  UPDATE overs SET runs=5,legal_balls=6,status='COMPLETE',actual_bucket='LOW',completed_at=now() WHERE id=oid;
  UPDATE matches SET last_seq=7 WHERE id=ma;
  UPDATE predictions SET status='SCORED',points=CASE bucket WHEN 'LOW' THEN 10 WHEN 'MID' THEN 3 ELSE 0 END,settled_at=now() WHERE over_id=oid AND status='PENDING';
  INSERT INTO player_innings_stats(innings_id,player_id,runs,balls_faced,fours) VALUES (iid,bat,4,6,1);
  INSERT INTO player_innings_stats(innings_id,player_id,legal_balls_bowled,runs_conceded) VALUES (iid,bowl,6,5);
  SELECT array_agg(seq ORDER BY seq) INTO actual FROM balls WHERE match_id=ma AND seq>3;
  expected:=ARRAY[4,5,6,7]::bigint[];
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'ordered replay failed'; END IF;
  SELECT array_agg(total_points ORDER BY rank) INTO actual FROM cycle_leaderboard WHERE cycle_id=cid;
  IF actual IS DISTINCT FROM ARRAY[10,3,0]::bigint[] THEN RAISE EXCEPTION 'leaderboard incorrect'; END IF;
  IF (SELECT count(*) FROM balls WHERE match_id=ma AND legal) <> 6 THEN RAISE EXCEPTION 'legal count incorrect'; END IF;
  BEGIN
    INSERT INTO match_cycles(match_id,cycle_no,overs_limit,status,started_at) VALUES (ma,2,5,'LIVE',now());
    RAISE EXCEPTION 'second live cycle accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  BEGIN
    INSERT INTO outbox_events(match_id,event_type,ball_seq,payload,idempotency_key) VALUES (ma,'BALL_COMMITTED',1,'{"type":"ball","seq":1}',ma||':1:ball');
    RAISE EXCEPTION 'duplicate outbox idempotency key accepted';
  EXCEPTION WHEN unique_violation THEN NULL; END;
  RAISE NOTICE 'Schema constraints, extras, replay, prediction ranking and append-only event log passed.';
END $$;
ROLLBACK;
