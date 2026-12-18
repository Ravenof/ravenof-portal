-- Avatarų vardai (880): kiekvienas avataras gauna VARDĄ ir TITULĄ – „Vardas, Titulas".
-- Keičiasi tik pavadinimai (cosmetics, shop_items, EN vertimas); id, failai ir nuosavybė lieka. Korvas nekeičiamas.
-- Idempotentiška.
update public.cosmetics set name = 'Torvis, Samdinys', updated_at = now() where id = 'av_samdinys';
update public.shop_items set name = 'Torvis, Samdinys', updated_at = now() where slug = 'av_samdinys';
update public.cosmetics set name = 'Jorė, Žvalgė', updated_at = now() where id = 'av_zvalge';
update public.shop_items set name = 'Jorė, Žvalgė', updated_at = now() where slug = 'av_zvalge';
update public.cosmetics set name = 'Hedviga, Taktikė', updated_at = now() where id = 'av_taktike';
update public.shop_items set name = 'Hedviga, Taktikė', updated_at = now() where slug = 'av_taktike';
update public.cosmetics set name = 'Morvydas, Nekronautas', updated_at = now() where id = 'av_nekronautas';
update public.shop_items set name = 'Morvydas, Nekronautas', updated_at = now() where slug = 'av_nekronautas';
update public.cosmetics set name = 'Kharn’as, Žarijų kalvis', updated_at = now() where id = 'av_zariju_kalvis';
update public.shop_items set name = 'Kharn’as, Žarijų kalvis', updated_at = now() where slug = 'av_zariju_kalvis';
update public.cosmetics set name = 'Zel’ira, Sutarčių ragana', updated_at = now() where id = 'av_sutarciu_ragana';
update public.shop_items set name = 'Zel’ira, Sutarčių ragana', updated_at = now() where slug = 'av_sutarciu_ragana';
update public.cosmetics set name = 'Aurelijus Vorenas, Vyriausiasis teisėjas', updated_at = now() where id = 'av_vyriausiasis_teisejas';
update public.shop_items set name = 'Aurelijus Vorenas, Vyriausiasis teisėjas', updated_at = now() where slug = 'av_vyriausiasis_teisejas';
update public.cosmetics set name = 'Agota, Geležinė sesuo', updated_at = now() where id = 'av_gelezine_sesuo';
update public.shop_items set name = 'Agota, Geležinė sesuo', updated_at = now() where slug = 'av_gelezine_sesuo';
update public.cosmetics set name = 'Mirelė, Kapų giedotoja', updated_at = now() where id = 'av_kapu_giedotoja';
update public.shop_items set name = 'Mirelė, Kapų giedotoja', updated_at = now() where slug = 'av_kapu_giedotoja';
update public.cosmetics set name = 'Tukas, Maršo būgnininkas', updated_at = now() where id = 'av_marso_bugnininkas';
update public.shop_items set name = 'Tukas, Maršo būgnininkas', updated_at = now() where slug = 'av_marso_bugnininkas';
update public.cosmetics set name = 'Ilvara, Stichijų magė', updated_at = now() where id = 'av_stygu_mage';
update public.shop_items set name = 'Ilvara, Stichijų magė', updated_at = now() where slug = 'av_stygu_mage';
update public.cosmetics set name = 'Oris, Tylos mokinys', updated_at = now() where id = 'av_tylos_mokinys';
update public.shop_items set name = 'Oris, Tylos mokinys', updated_at = now() where slug = 'av_tylos_mokinys';
update public.cosmetics set name = 'Mara Juodbangė, Kapitonė', updated_at = now() where id = 'av_kapitone';
update public.shop_items set name = 'Mara Juodbangė, Kapitonė', updated_at = now() where slug = 'av_kapitone';
update public.cosmetics set name = 'Nikas Žvitrusis, Šešėlių kišenvagis', updated_at = now() where id = 'av_seseliu_kisenvagis';
update public.shop_items set name = 'Nikas Žvitrusis, Šešėlių kišenvagis', updated_at = now() where slug = 'av_seseliu_kisenvagis';
update public.cosmetics set name = 'Galvydas, Aušros riteris', updated_at = now() where id = 'av_ausros_riteris';
update public.shop_items set name = 'Galvydas, Aušros riteris', updated_at = now() where slug = 'av_ausros_riteris';
update public.cosmetics set name = 'Benigna, Varpų gydytoja', updated_at = now() where id = 'av_varpu_gydytoja';
update public.shop_items set name = 'Benigna, Varpų gydytoja', updated_at = now() where slug = 'av_varpu_gydytoja';
update public.cosmetics set name = 'Urgok’as, Gaujos vadas', updated_at = now() where id = 'av_gaujos_vadas';
update public.shop_items set name = 'Urgok’as, Gaujos vadas', updated_at = now() where slug = 'av_gaujos_vadas';
update public.cosmetics set name = 'Bruzga, Pelkių žiniuonė', updated_at = now() where id = 'av_pelkiu_ziniuone';
update public.shop_items set name = 'Bruzga, Pelkių žiniuonė', updated_at = now() where slug = 'av_pelkiu_ziniuone';
update public.cosmetics set name = 'Kasijus, Arenos čempionas', updated_at = now() where id = 'av_arenos_cempionas';
update public.shop_items set name = 'Kasijus, Arenos čempionas', updated_at = now() where slug = 'av_arenos_cempionas';
update public.cosmetics set name = 'Nerilė, Varnų pranašė', updated_at = now() where id = 'av_varnu_pranase';
update public.shop_items set name = 'Nerilė, Varnų pranašė', updated_at = now() where slug = 'av_varnu_pranase';

insert into public.content_translations (owner_type, owner_id, locale, field, value) values
  ('cosmetic','av_samdinys','en','name','Torvis, the Sellsword'),
  ('cosmetic','av_zvalge','en','name','Jorė, the Scout'),
  ('cosmetic','av_taktike','en','name','Hedviga, the Tactician'),
  ('cosmetic','av_nekronautas','en','name','Morvydas, the Necronaut'),
  ('cosmetic','av_zariju_kalvis','en','name','Kharn’as, the Ember Smith'),
  ('cosmetic','av_sutarciu_ragana','en','name','Zel’ira, the Pact Witch'),
  ('cosmetic','av_vyriausiasis_teisejas','en','name','Aurelijus Vorenas, the High Judge'),
  ('cosmetic','av_gelezine_sesuo','en','name','Agota, the Iron Sister'),
  ('cosmetic','av_kapu_giedotoja','en','name','Mirelė, the Grave Singer'),
  ('cosmetic','av_marso_bugnininkas','en','name','Tukas, the March Drummer'),
  ('cosmetic','av_stygu_mage','en','name','Ilvara, the Elemental Mage'),
  ('cosmetic','av_tylos_mokinys','en','name','Oris, the Disciple of Silence'),
  ('cosmetic','av_kapitone','en','name','Mara Juodbangė, the Captain'),
  ('cosmetic','av_seseliu_kisenvagis','en','name','Nikas Žvitrusis, the Shadow Pickpocket'),
  ('cosmetic','av_ausros_riteris','en','name','Galvydas, the Dawn Knight'),
  ('cosmetic','av_varpu_gydytoja','en','name','Benigna, the Bell Healer'),
  ('cosmetic','av_gaujos_vadas','en','name','Urgok’as, the Pack Boss'),
  ('cosmetic','av_pelkiu_ziniuone','en','name','Bruzga, the Swamp Wisewoman'),
  ('cosmetic','av_arenos_cempionas','en','name','Kasijus, the Arena Champion'),
  ('cosmetic','av_varnu_pranase','en','name','Nerilė, the Raven Prophetess')
on conflict (owner_type, owner_id, locale, field) do update set value = excluded.value;
